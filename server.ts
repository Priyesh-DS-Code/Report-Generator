import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ReportState } from './src/types/report';
import { buildServerDrillBitPdf } from './src/utils/serverPdfBuilder';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,32}$/;
const MAX_STORED_REPORTS = 50;
const CACHE_DIR = path.resolve(os.tmpdir(), 'drillbit-qr-cache');

try {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
} catch {
  // Fallback to in-memory cache if temp dir cannot be created
}

interface StoredReportEntry {
  state?: ReportState;
  stateJson?: string;
  pdfBuffer?: Buffer;
  fileName: string;
  updatedAt: number;
}

const reportStore = new Map<string, StoredReportEntry>();

function resolveSafeCachePath(id: string, ext: '.json' | '.pdf'): string | null {
  if (!VALID_ID_RE.test(id)) return null;
  const resolved = path.resolve(CACHE_DIR, `${id}${ext}`);
  if (!resolved.startsWith(CACHE_DIR + path.sep)) return null;
  return resolved;
}

function readDiskEntry(id: string): StoredReportEntry | undefined {
  const jsonPath = resolveSafeCachePath(id, '.json');
  const pdfPath = resolveSafeCachePath(id, '.pdf');
  let state: ReportState | undefined;
  let stateJson: string | undefined;
  let fileName = 'db_report_Author.pdf';
  let updatedAt = Date.now();

  if (jsonPath && fs.existsSync(jsonPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as {
        state?: ReportState;
        fileName?: string;
        updatedAt?: number;
      };
      if (parsed?.state?.metadata) {
        state = parsed.state;
        stateJson = JSON.stringify(parsed.state);
        fileName = sanitizeDownloadFileName(parsed.fileName);
        updatedAt = parsed.updatedAt || Date.now();
      }
    } catch {
      // Ignore corrupt disk snapshot
    }
  }

  let pdfBuffer: Buffer | undefined;
  if (pdfPath && fs.existsSync(pdfPath)) {
    try {
      const buf = fs.readFileSync(pdfPath);
      if (buf.length >= 16 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
        pdfBuffer = buf;
      }
    } catch {
      // Ignore unreadable pdf cache
    }
  }

  if (!state && !pdfBuffer) return undefined;
  const entry: StoredReportEntry = { state, stateJson, pdfBuffer, fileName, updatedAt };
  reportStore.set(id, entry);
  return entry;
}

function writeDiskSnapshot(id: string, state: ReportState, fileName: string, clearPdf: boolean): void {
  const jsonPath = resolveSafeCachePath(id, '.json');
  if (jsonPath) {
    try {
      fs.writeFileSync(
        jsonPath,
        JSON.stringify({ state, fileName, updatedAt: Date.now() }),
        'utf8'
      );
    } catch {
      // Non-fatal disk cache failure
    }
  }
  if (clearPdf) {
    const pdfPath = resolveSafeCachePath(id, '.pdf');
    if (pdfPath && fs.existsSync(pdfPath)) {
      try {
        fs.unlinkSync(pdfPath);
      } catch {
        // Non-fatal
      }
    }
  }
}

function writeDiskPdf(id: string, buf: Buffer): void {
  const pdfPath = resolveSafeCachePath(id, '.pdf');
  if (pdfPath) {
    try {
      fs.writeFileSync(pdfPath, buf);
    } catch {
      // Non-fatal disk cache failure
    }
  }
}

function sanitizeDownloadFileName(rawName: string | undefined): string {
  const trimmed = String(rawName || '').trim();
  if (/^db_report_[a-zA-Z0-9_]{1,64}\.pdf$/.test(trimmed)) {
    return trimmed;
  }
  const stem = trimmed
    .replace(/\.pdf$/i, '')
    .replace(/^db_report_/i, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `db_report_${stem || 'Author'}.pdf`;
}

function pruneOldEntries(): void {
  if (reportStore.size <= MAX_STORED_REPORTS) return;
  let oldestKey: string | null = null;
  let oldestTime = Infinity;
  for (const [key, entry] of reportStore.entries()) {
    if (entry.updatedAt < oldestTime) {
      oldestTime = entry.updatedAt;
      oldestKey = key;
    }
  }
  if (oldestKey) {
    reportStore.delete(oldestKey);
    for (const ext of ['.json', '.pdf'] as const) {
      const p = resolveSafeCachePath(oldestKey, ext);
      if (p && fs.existsSync(p)) {
        try {
          fs.unlinkSync(p);
        } catch {
          // Non-fatal
        }
      }
    }
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  // JSON snapshot storage for live QR report hydration
  app.post(
    '/api/qr-reports/:id',
    express.json({ limit: '8mb' }),
    (req, res) => {
      const { id } = req.params;
      if (!VALID_ID_RE.test(id)) {
        res.status(400).json({ error: 'Invalid report identifier.' });
        return;
      }

      const body = req.body as { state?: ReportState; fileName?: string } | undefined;
      if (!body || !body.state || typeof body.state !== 'object' || !body.state.metadata) {
        res.status(400).json({ error: 'Invalid report payload.' });
        return;
      }

      const fileName = sanitizeDownloadFileName(
        body.fileName || `db_report_${body.state.metadata.authorName || 'Author'}.pdf`
      );
      const nextStateJson = JSON.stringify(body.state);
      const existing = reportStore.get(id) ?? readDiskEntry(id);
      const stateChanged =
        existing?.fileName !== fileName ||
        (existing?.stateJson !== undefined && existing.stateJson !== nextStateJson);

      reportStore.set(id, {
        state: body.state,
        stateJson: nextStateJson,
        // Keep uploaded high-fidelity PDF unless the report content or author filename changed
        pdfBuffer: stateChanged ? undefined : existing?.pdfBuffer,
        fileName,
        updatedAt: Date.now(),
      });
      writeDiskSnapshot(id, body.state, fileName, Boolean(stateChanged));
      pruneOldEntries();

      res.status(200).json({ ok: true, id, fileName });
    }
  );

  // Store generated PDF bytes so QR scans immediately serve `db_report_<Author_Name>.pdf`
  app.post(
    '/api/qr-reports/:id/pdf',
    express.raw({ type: 'application/pdf', limit: '25mb' }),
    (req, res) => {
      const { id } = req.params;
      if (!VALID_ID_RE.test(id)) {
        res.status(400).json({ error: 'Invalid report identifier.' });
        return;
      }

      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length < 16 || buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
        res.status(400).json({ error: 'Uploaded file must be a valid PDF document.' });
        return;
      }

      const rawHeaderName =
        typeof req.query.fileName === 'string' ? req.query.fileName : undefined;
      const existing = reportStore.get(id) ?? readDiskEntry(id);
      const fileName = sanitizeDownloadFileName(rawHeaderName || existing?.fileName);

      reportStore.set(id, {
        state: existing?.state,
        stateJson: existing?.stateJson,
        pdfBuffer: buf,
        fileName,
        updatedAt: Date.now(),
      });
      writeDiskPdf(id, buf);
      pruneOldEntries();

      res.status(200).json({ ok: true, id, fileName, byteSize: buf.length });
    }
  );

  // Retrieve saved JSON report snapshot for client-side inspection
  app.get('/api/qr-reports/:id', (req, res) => {
    const { id } = req.params;
    if (!VALID_ID_RE.test(id)) {
      res.status(400).json({ error: 'Invalid report identifier.' });
      return;
    }

    const entry = reportStore.get(id) ?? readDiskEntry(id);
    if (!entry || !entry.state) {
      res.status(404).json({ error: 'Report snapshot not found.' });
      return;
    }

    res.status(200).json({
      id,
      fileName: entry.fileName,
      state: entry.state,
    });
  });

  // Scannable QR endpoint: ALWAYS immediately serves a real downloadable PDF named
  // `db_report_<Author_Name>.pdf` — using the cached canvas PDF if available, or generating
  // an instant server-side DrillBit PDF from the synced report state (works on every phone/browser).
  app.get('/qr/:id/:filename', (req, res, next) => {
    const { id, filename } = req.params;
    if (!VALID_ID_RE.test(id)) {
      next();
      return;
    }

    if (req.query.view === 'editor') {
      next();
      return;
    }

    const entry = reportStore.get(id) ?? readDiskEntry(id);
    const safeFileName = sanitizeDownloadFileName(filename || entry?.fileName);

    let pdfToSend = entry?.pdfBuffer;
    if (!pdfToSend) {
      const rawSim = typeof req.query.sim === 'string' ? Number(req.query.sim) : NaN;
      pdfToSend = buildServerDrillBitPdf(entry?.state, {
        submissionId: id,
        fileName: safeFileName,
        authorFromQuery: typeof req.query.author === 'string' ? req.query.author : undefined,
        titleFromQuery: typeof req.query.title === 'string' ? req.query.title : undefined,
        similarityFromQuery: Number.isFinite(rawSim) ? rawSim : undefined,
      });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeFileName}"; filename*=UTF-8''${encodeURIComponent(safeFileName)}`
    );
    res.setHeader('Content-Length', String(pdfToSend.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(pdfToSend);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build artifacts not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DrillBit Report Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
