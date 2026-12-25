import { generateClientTokenFromReadWriteToken } from '@vercel/blob/client';
import {
  getBlobReadWriteToken,
  getQrBlobAccess,
  getQrPdfPathname,
  MAX_QR_PDF_BYTES,
  sanitizeQrDownloadFileName,
  VALID_QR_ID_RE,
} from '../../../server/qrBlobHelpers.js';

interface ServerlessRequest {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ServerlessResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ServerlessResponse;
  json: (payload: unknown) => void;
}

function getQueryString(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] || '';
  return value || '';
}

function parseJsonBody(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  const id = getQueryString(req.query?.id).trim();
  if (!VALID_QR_ID_RE.test(id)) {
    res.status(400).json({ error: 'Invalid report identifier.' });
    return;
  }

  const rwToken = getBlobReadWriteToken();
  if (!rwToken) {
    res.status(503).json({
      error: 'Vercel Blob is not connected yet. Add a Blob store in Vercel to enable persistent QR PDF downloads.',
    });
    return;
  }

  const body = parseJsonBody(req.body);
  const fileName = sanitizeQrDownloadFileName(
    typeof body.fileName === 'string' ? body.fileName : undefined
  );
  const pathname = getQrPdfPathname(id);
  const access = getQrBlobAccess();

  try {
    const clientToken = await generateClientTokenFromReadWriteToken({
      token: rwToken,
      pathname,
      allowedContentTypes: ['application/pdf'],
      maximumSizeInBytes: MAX_QR_PDF_BYTES,
      addRandomSuffix: false,
      allowOverwrite: true,
      validUntil: Date.now() + 5 * 60 * 1000,
    });

    res.status(200).json({
      mode: 'blob',
      token: clientToken,
      pathname,
      access,
      fileName,
    });
  } catch {
    res.status(502).json({ error: 'Failed to prepare QR PDF upload token.' });
  }
}
