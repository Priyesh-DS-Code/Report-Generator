import {
  analyzeRealPlagiarism,
  PlagiarismApiError,
} from '../../server/plagiarismService.js';

interface ServerlessRequest {
  method?: string;
  body?: unknown;
}

interface ServerlessResponse {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ServerlessResponse;
  json: (payload: unknown) => void;
}

function parseRequestBody(rawBody: unknown): Record<string, unknown> | null {
  if (!rawBody) return null;
  if (typeof rawBody === 'string') {
    try {
      const parsed = JSON.parse(rawBody);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }
  return typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : null;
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

  const body = parseRequestBody(req.body);
  if (!body) {
    res.status(400).json({ error: 'Invalid analysis request payload.' });
    return;
  }

  const title =
    typeof body.title === 'string' ? body.title.trim().slice(0, 300) : 'Academic Manuscript';
  const paragraphs = Array.isArray(body.paragraphs)
    ? body.paragraphs
        .filter((p): p is string => typeof p === 'string')
        .map((p) => p.trim().slice(0, 1400))
        .filter((p) => p.length >= 25)
        .slice(0, 60)
    : [];
  const excludeDomains = Array.isArray(body.excludeDomains)
    ? body.excludeDomains
        .filter((d): d is string => typeof d === 'string')
        .map((d) => d.trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 60)
    : [];
  const rawTarget = Number(body.targetSourceCount);
  const targetSourceCount = Number.isFinite(rawTarget)
    ? Math.max(1, Math.min(12, Math.round(rawTarget)))
    : 8;

  if (!title && paragraphs.length === 0) {
    res.status(400).json({ error: 'Provide a report title or body text to scan.' });
    return;
  }

  try {
    const result = await analyzeRealPlagiarism({
      title,
      paragraphs,
      targetSourceCount,
      excludeDomains,
    });
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof PlagiarismApiError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to run web plagiarism analysis.' });
  }
}
