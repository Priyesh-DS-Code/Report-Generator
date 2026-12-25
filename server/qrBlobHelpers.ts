export const VALID_QR_ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;
export const MAX_QR_PDF_BYTES = 25 * 1024 * 1024;
export const MAX_QR_STATE_BYTES = 8 * 1024 * 1024;

export function sanitizeQrDownloadFileName(raw?: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_.-]/g, '_');
  if (/^db_report_[a-zA-Z0-9_]{1,64}\.pdf$/.test(cleaned)) {
    return cleaned;
  }
  const stem = cleaned
    .replace(/\.pdf$/i, '')
    .replace(/^db_report_/i, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `db_report_${stem || 'Author'}.pdf`;
}

export function getQrBlobAccess(): 'public' | 'private' {
  return process.env.BLOB_ACCESS === 'private' ? 'private' : 'public';
}

export function getQrPdfPathname(id: string): string {
  return `qr-reports/${id}/report.pdf`;
}

export function getQrStatePathname(id: string): string {
  return `qr-reports/${id}/state.json`;
}

export function getBlobReadWriteToken(): string {
  return (process.env.BLOB_READ_WRITE_TOKEN || '').trim();
}
