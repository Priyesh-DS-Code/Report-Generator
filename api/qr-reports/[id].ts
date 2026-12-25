import { get, put } from '@vercel/blob';
import {
  getBlobReadWriteToken,
  getQrBlobAccess,
  getQrStatePathname,
  MAX_QR_STATE_BYTES,
  sanitizeQrDownloadFileName,
  VALID_QR_ID_RE,
} from '../../server/qrBlobHelpers.js';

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

function parseJsonBody(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
}

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const id = getQueryString(req.query?.id).trim();
  if (!VALID_QR_ID_RE.test(id)) {
    res.status(400).json({ error: 'Invalid report identifier.' });
    return;
  }

  const token = getBlobReadWriteToken();
  if (!token) {
    res.status(503).json({
      error: 'QR cloud storage is not configured yet. Connect Vercel Blob to enable QR PDF downloads.',
    });
    return;
  }

  const access = getQrBlobAccess();
  const statePath = getQrStatePathname(id);

  if (req.method === 'POST') {
    const body = parseJsonBody(req.body);
    const state = body?.state as { metadata?: { authorName?: string } } | undefined;
    if (!body || !state || typeof state !== 'object' || !state.metadata) {
      res.status(400).json({ error: 'Invalid report payload.' });
      return;
    }

    const fileName = sanitizeQrDownloadFileName(
      typeof body.fileName === 'string'
        ? body.fileName
        : `db_report_${state.metadata.authorName || 'Author'}.pdf`
    );

    const serialized = JSON.stringify({ fileName, state, updatedAt: Date.now() });
    if (Buffer.byteLength(serialized, 'utf8') > MAX_QR_STATE_BYTES) {
      res.status(413).json({ error: 'Report snapshot is too large to sync.' });
      return;
    }

    try {
      await put(statePath, serialized, {
        access,
        token,
        contentType: 'application/json',
        addRandomSuffix: false,
        allowOverwrite: true,
      });
      res.status(200).json({ ok: true, id, fileName });
    } catch {
      res.status(502).json({ error: 'Failed to save report snapshot to Vercel Blob.' });
    }
    return;
  }

  if (req.method === 'GET') {
    try {
      const result = await get(statePath, { access, token, useCache: false });
      if (!result || result.statusCode !== 200) {
        res.status(404).json({ error: 'Report snapshot not found.' });
        return;
      }
      const text = await new Response(result.stream).text();
      const parsed = JSON.parse(text) as { fileName?: string; state?: unknown };
      res.status(200).json({
        id,
        fileName: sanitizeQrDownloadFileName(parsed.fileName),
        state: parsed.state,
      });
    } catch {
      res.status(404).json({ error: 'Report snapshot not found.' });
    }
    return;
  }

  res.setHeader('Allow', 'GET, POST');
  res.status(405).json({ error: 'Method not allowed.' });
}
