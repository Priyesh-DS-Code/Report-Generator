import type { ReportMetadata } from '../types/report';

export interface QrRouteMatch {
  submissionId: string;
  fileName: string;
  authorFromQuery?: string;
  titleFromQuery?: string;
  similarityFromQuery?: number;
}

/**
 * Builds the official DrillBit QR report filename from the Author Name:
 * e.g. "Muskan Shrestha" -> "db_report_Muskan_Shrestha.pdf"
 */
export function buildAuthorReportFileName(authorName: string): string {
  const safeName = String(authorName || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `db_report_${safeName || 'Author'}.pdf`;
}

/**
 * Sanitizes a submission ID to safe alphanumeric/underscore/hyphen characters.
 */
export function sanitizeSubmissionId(submissionId: string): string {
  const safe = String(submissionId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 32);
  return safe || '0000000';
}

/**
 * Builds the scannable QR code URL that resolves directly to `db_report_<Author_Name>.pdf`
 * (or auto-generates and downloads it if not yet cached on the server).
 */
export function buildQrReportUrl(
  origin: string,
  metadata: Pick<ReportMetadata, 'submissionId' | 'authorName' | 'title'>,
  _overallSimilarity?: number
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const safeId = sanitizeSubmissionId(metadata.submissionId);
  const fileName = buildAuthorReportFileName(metadata.authorName);

  return `${cleanOrigin}/qr/${encodeURIComponent(safeId)}/${encodeURIComponent(fileName)}`;
}

/**
 * Parses a QR scan route like `/qr/5628042/db_report_Muskan_Shrestha.pdf?author=Muskan+Shrestha`.
 */
export function parseQrRoute(pathname: string, search: string): QrRouteMatch | null {
  const match = pathname.match(/^\/qr\/([a-zA-Z0-9_-]{1,32})\/([^/]+)$/);
  if (!match) return null;

  const submissionId = sanitizeSubmissionId(match[1]);
  let decodedFile = '';
  try {
    decodedFile = decodeURIComponent(match[2]);
  } catch {
    decodedFile = match[2];
  }

  const params = new URLSearchParams(search);
  const authorFromQuery = params.get('author')?.trim().slice(0, 120) || undefined;
  const titleFromQuery = params.get('title')?.trim().slice(0, 240) || undefined;
  const rawSim = params.get('sim');
  const parsedSim = rawSim !== null && rawSim !== '' ? Number(rawSim) : NaN;
  const similarityFromQuery =
    Number.isFinite(parsedSim) && parsedSim >= 0 && parsedSim <= 100
      ? Math.round(parsedSim)
      : undefined;

  const fileName = /^db_report_[a-zA-Z0-9_]{1,64}\.pdf$/.test(decodedFile)
    ? decodedFile
    : buildAuthorReportFileName(authorFromQuery || 'Author');

  return {
    submissionId,
    fileName,
    authorFromQuery,
    titleFromQuery,
    similarityFromQuery,
  };
}
