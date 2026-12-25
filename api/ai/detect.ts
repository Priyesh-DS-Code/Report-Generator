import {
  AiDetectionError,
  analyzeRealAiWriting,
} from '../../server/aiDetectionService.js';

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
    res.status(400).json({ error: 'Invalid AI detection request payload.' });
    return;
  }

  const title =
    typeof body.title === 'string' ? body.title.trim().slice(0, 300) : 'Academic Manuscript';

  const rawSentences = Array.isArray(body.sentences) ? body.sentences : [];
  const sentences: Array<{ id: string; text: string; wordCount?: number }> = [];
  for (const item of rawSentences) {
    if (sentences.length >= 250) break;
    if (!item || typeof item !== 'object') continue;
    const rec = item as { id?: unknown; text?: unknown; wordCount?: unknown };
    const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 64) : '';
    const text =
      typeof rec.text === 'string'
        ? rec.text.replace(/\s+/g, ' ').trim().slice(0, 1200)
        : '';
    if (!id || text.length < 10) continue;
    const wc = Number(rec.wordCount);
    sentences.push({
      id,
      text,
      ...(Number.isFinite(wc) && wc > 0 ? { wordCount: Math.round(wc) } : {}),
    });
  }

  if (sentences.length === 0) {
    res.status(400).json({ error: 'No eligible body sentences provided for AI detection.' });
    return;
  }

  try {
    const result = await analyzeRealAiWriting({ title, sentences });
    res.status(200).json(result);
  } catch (err) {
    if (err instanceof AiDetectionError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to run real AI detection.' });
  }
}
