import { get } from '@vercel/blob';
import {
  getBlobReadWriteToken,
  getQrBlobAccess,
  getQrPdfPathname,
  getQrStatePathname,
  sanitizeQrDownloadFileName,
  VALID_QR_ID_RE,
} from '../server/qrBlobHelpers.js';
import type { ReportState } from '../src/types/report.js';
import { buildServerDrillBitPdf } from '../src/utils/serverPdfBuilder.js';

interface ServerlessRequest {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface ServerlessResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ServerlessResponse;
  send: (body: Buffer | string) => void;
  json: (payload: unknown) => void;
}

function getQueryString(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] || '';
  return value || '';
}

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  const id = getQueryString(req.query?.id).trim();
  if (!VALID_QR_ID_RE.test(id)) {
    res.status(400).json({ error: 'Invalid report identifier.' });
    return;
  }

  const rawFileName = getQueryString(req.query?.filename);
  let decodedFileName = rawFileName;
  try {
    decodedFileName = decodeURIComponent(rawFileName);
  } catch {
    decodedFileName = rawFileName;
  }
  const safeFileName = sanitizeQrDownloadFileName(decodedFileName);

  const token = getBlobReadWriteToken();
  const access = getQrBlobAccess();
  let pdfBuffer: Buffer | null = null;
  let savedState: ReportState | undefined;

  if (token) {
    // 1. Always prefer the EXACT PDF file that was downloaded by the user
    try {
      const pdfBlob = await get(getQrPdfPathname(id), {
        access,
        token,
        useCache: false,
      });
      if (pdfBlob && pdfBlob.statusCode === 200) {
        const arrBuf = await new Response(pdfBlob.stream).arrayBuffer();
        const candidate = Buffer.from(arrBuf);
        if (candidate.length >= 16 && candidate.subarray(0, 5).toString('ascii') === '%PDF-') {
          pdfBuffer = candidate;
        }
      }
    } catch {
      // Fall through to state snapshot fallback
    }

    // 2. Fallback: load saved report JSON snapshot to generate a matching PDF
    if (!pdfBuffer) {
      try {
        const stateBlob = await get(getQrStatePathname(id), {
          access,
          token,
          useCache: false,
        });
        if (stateBlob && stateBlob.statusCode === 200) {
          const text = await new Response(stateBlob.stream).text();
          const parsed = JSON.parse(text) as { state?: ReportState };
          savedState = parsed?.state;
        }
      } catch {
        // Fall through to minimal server PDF
      }
    }
  }

  if (!pdfBuffer) {
    const rawSim = getQueryString(req.query?.sim);
    const parsedSim = rawSim !== '' ? Number(rawSim) : NaN;
    pdfBuffer = buildServerDrillBitPdf(savedState, {
      submissionId: id,
      fileName: safeFileName,
      authorFromQuery: getQueryString(req.query?.author) || undefined,
      titleFromQuery: getQueryString(req.query?.title) || undefined,
      similarityFromQuery: Number.isFinite(parsedSim) ? parsedSim : undefined,
    });
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodeURIComponent(safeFileName)}`
  );
  res.setHeader('Content-Length', String(pdfBuffer.length));
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'HEAD') {
    res.status(200).send('');
    return;
  }
  res.status(200).send(pdfBuffer);
}
