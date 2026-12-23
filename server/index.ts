import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVER_SCENARIOS } from './scenarios.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'server', 'data');
const layoutFile = path.join(dataDir, 'blueprint-v3.json');
const saveDbFile = path.join(dataDir, 'lsslsi-saves.sqlite');

const app = express();
const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';

app.use(cors());
app.use(express.json({ limit: '1mb' }));

interface SavedLayoutPayload {
  positions: Record<string, { x: number; y: number }>;
  stats?: Record<string, number>;
  savedAt: string;
}

const telemetrySnapshots: Array<{ recordedAt: string; stats: Record<string, number> }> = [];

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'lsslsi-express-server',
    uptimeSec: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/scenarios', (_req, res) => {
  res.json({ scenarios: SERVER_SCENARIOS });
});

app.get('/api/layouts', (_req, res) => {
  try {
    if (fs.existsSync(layoutFile)) {
      const raw = fs.readFileSync(layoutFile, 'utf-8');
      res.json(JSON.parse(raw));
      return;
    }
  } catch (err) {
    console.warn('[express] Failed reading saved blueprint:', err);
  }
  res.json({ blueprint: null, savedAt: null });
});

app.post('/api/layouts', (req, res) => {
  const { blueprint, stats } = req.body ?? {};
  if (!blueprint || !Array.isArray(blueprint.nodes) || !Array.isArray(blueprint.links)) {
    res.status(400).json({ error: 'Valid v3 blueprint (nodes + links) is required' });
    return;
  }

  const payload = {
    blueprint,
    stats,
    savedAt: new Date().toISOString(),
  };

  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(layoutFile, JSON.stringify(payload, null, 2), 'utf-8');
    if (stats) {
      telemetrySnapshots.unshift({ recordedAt: payload.savedAt, stats });
      if (telemetrySnapshots.length > 30) telemetrySnapshots.pop();
    }
    res.json({ ok: true, savedAt: payload.savedAt });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save blueprint' });
  }
});

app.post('/api/echo', (req, res) => {
  const started = performance.now();
  const { traceId, method, path: reqPath } = req.body ?? {};
  const jitterMs = Math.floor(Math.random() * 14) + 2;
  setTimeout(() => {
    res.json({
      ok: true,
      traceId: traceId ?? 'express-echo',
      method: method ?? 'GET',
      path: reqPath ?? '/',
      serverLatencyMs: Math.round(performance.now() - started),
      handledBy: 'express-backend',
    });
  }, jitterMs);
});

app.get('/api/telemetry', (_req, res) => {
  res.json({ snapshots: telemetrySnapshots });
});

// Real .sqlite binary file persistence for the game's SQLite Save DB
app.get('/api/save-db', (_req, res) => {
  try {
    if (fs.existsSync(saveDbFile)) {
      res.setHeader('Content-Type', 'application/x-sqlite3');
      res.sendFile(saveDbFile);
      return;
    }
  } catch (err) {
    console.warn('[express] Failed reading save DB:', err);
  }
  res.status(204).end();
});

app.post('/api/save-db', express.raw({ type: 'application/octet-stream', limit: '5mb' }), (req, res) => {
  try {
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length < 16) {
      res.status(400).json({ error: 'Valid SQLite binary buffer required' });
      return;
    }
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(saveDbFile, body);
    res.json({ ok: true, bytes: body.length, savedAt: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed saving .sqlite file' });
  }
});

// Serve built Vite frontend in production mode
const distDir = path.join(rootDir, 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.wasm')) {
          res.setHeader('Content-Type', 'application/wasm');
        }
      },
    })
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const server = app.listen(PORT, HOST, () => {
  console.log(`[LSSLSI Express] Listening on http://${HOST}:${PORT}`);
});

const shutdown = (signal: string) => {
  console.log(`[LSSLSI Express] Received ${signal}, shutting down gracefully...`);
  server.close(() => process.exit(0));
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
