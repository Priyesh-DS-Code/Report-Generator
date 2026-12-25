import { put } from '@vercel/blob/client';
import { sanitizeSubmissionId } from './qrReport';

interface PdfTokenResponse {
  mode?: 'blob' | 'direct';
  token?: string;
  pathname?: string;
  access?: 'public' | 'private';
}

/**
 * Uploads the exact generated PDF bytes so scanning the Page 1 QR code automatically downloads
 * the identical file on any phone/browser.
 * - On Vercel (when Vercel Blob is connected): uploads directly from browser to Vercel Blob
 *   using a short-lived server-issued token (bypasses Vercel's 4.5MB serverless body limit).
 * - On local/AI Studio server (`server.ts`): falls back to direct POST `/api/qr-reports/:id/pdf`.
 */
export async function uploadQrPdfToCache(
  submissionId: string,
  fileName: string,
  pdfBlob: Blob
): Promise<{ ok: boolean; error?: string }> {
  const safeId = sanitizeSubmissionId(submissionId);

  try {
    const tokenResp = await fetch(`/api/qr-reports/${encodeURIComponent(safeId)}/pdf-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName }),
    });

    if (tokenResp.ok) {
      const tokenData = (await tokenResp.json()) as PdfTokenResponse;
      if (
        tokenData.mode === 'blob' &&
        tokenData.token &&
        tokenData.pathname
      ) {
        await put(tokenData.pathname, pdfBlob, {
          access: tokenData.access === 'private' ? 'private' : 'public',
          token: tokenData.token,
          contentType: 'application/pdf',
          multipart: pdfBlob.size > 4 * 1024 * 1024,
        });
        return { ok: true };
      }
    } else if (tokenResp.status === 503) {
      const errData = (await tokenResp.json().catch(() => null)) as { error?: string } | null;
      return {
        ok: false,
        error: errData?.error || 'Vercel Blob storage is not connected yet.',
      };
    }

    // Fallback for local Express server (`server.ts`)
    const directResp = await fetch(
      `/api/qr-reports/${encodeURIComponent(safeId)}/pdf?fileName=${encodeURIComponent(fileName)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/pdf' },
        body: pdfBlob,
      }
    );
    if (!directResp.ok) {
      return { ok: false, error: `QR PDF upload failed (HTTP ${directResp.status}).` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to sync PDF to QR storage.' };
  }
}
