import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVER_SCENARIOS } from './scenarios.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'server', 'data');

const app = express();
const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const MAX_WORKSPACE_FILES = 200;
const MAX_RATE_KEYS = 10_000;
const MAX_BLUEPRINT_NODES = 60;
const MAX_BLUEPRINT_LINKS = 120;

const ALLOWED_ORIGINS = new Set(
  (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);

app.set('trust proxy', 1);
app.disable('x-powered-by');

// Production security headers + Content-Security-Policy (WASM-safe)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'self'",
    ].join('; ')
  );
  next();
});

// Tightened CORS: allow same-origin requests, local dev origins, and explicitly configured origins
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
        ALLOWED_ORIGINS.has(origin)
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'X-LSSLSI-Workspace'],
  })
);

app.use(express.json({ limit: '512kb' }));

// Bounded sliding-window API rate limiter (protects public Northflank deploy & prevents memory exhaustion)
const rateMap = new Map<string, { count: number; resetAt: number }>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 120;

function apiRateLimiter(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = rateMap.get(ip);
  if (!entry || now > entry.resetAt) {
    if (rateMap.size >= MAX_RATE_KEYS) {
      // Evict expired entries first; if still full, drop oldest key
      for (const [k, v] of rateMap.entries()) {
        if (now > v.resetAt) rateMap.delete(k);
        if (rateMap.size < MAX_RATE_KEYS) break;
      }
      if (rateMap.size >= MAX_RATE_KEYS) {
        const firstKey = rateMap.keys().next().value;
        if (firstKey) rateMap.delete(firstKey);
      }
    }
    rateMap.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return next();
  }
  entry.count++;
  if (entry.count > RATE_MAX_REQ) {
    res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
    res.status(429).json({ error: 'Too many requests — slow down briefly.' });
    return;
  }
  next();
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rateMap.entries()) {
    if (now > v.resetAt) rateMap.delete(k);
  }
}, 60_000).unref();

app.use('/api', apiRateLimiter);

/** Strict workspace ID validation to prevent path traversal & cross-tenant collisions */
function resolveWorkspaceId(req: Request): { ok: true; wsId: string } | { ok: false } {
  const headerRaw = req.header('x-lsslsi-workspace');
  const queryRaw = typeof req.query.ws === 'string' ? req.query.ws : undefined;
  const supplied = (headerRaw ?? queryRaw)?.trim();
  if (!supplied) return { ok: true, wsId: 'default' };
  if (/^[a-zA-Z0-9_-]{8,64}$/.test(supplied)) return { ok: true, wsId: supplied };
  return { ok: false };
}

function getWorkspacePaths(wsId: string) {
  const layoutFile = path.resolve(dataDir, `bp_${wsId}.json`);
  const saveDbFile = path.resolve(dataDir, `ws_${wsId}.sqlite`);
  const resolvedRoot = path.resolve(dataDir) + path.sep;
  if (!layoutFile.startsWith(resolvedRoot) || !saveDbFile.startsWith(resolvedRoot)) {
    throw new Error('Invalid workspace path');
  }
  return { layoutFile, saveDbFile };
}

/** Disk cap: keep at most MAX_WORKSPACE_FILES .sqlite/.json files (LRU prune oldest) */
function pruneOldWorkspaceFiles(): void {
  try {
    if (!fs.existsSync(dataDir)) return;
    const files = fs
      .readdirSync(dataDir)
      .filter((f) => f.endsWith('.sqlite') || f.endsWith('.json'))
      .map((f) => {
        const full = path.join(dataDir, f);
        return { full, mtime: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);

    if (files.length > MAX_WORKSPACE_FILES) {
      for (const old of files.slice(MAX_WORKSPACE_FILES)) {
        fs.unlinkSync(old.full);
      }
    }
  } catch {
    // non-fatal cleanup error
  }
}

const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'utf8');
// Scoped per-workspace telemetry (prevents cross-tenant data leakage)
const telemetryByWorkspace = new Map<string, Array<{ recordedAt: string; stats: Record<string, number> }>>();

app.get('/api/health', (_req, res) => {
  const memMb = Math.round(process.memoryUsage().rss / (1024 * 1024));
  res.json({
    ok: true,
    service: 'lsslsi-express-server',
    version: '3.3.0',
    uptimeSec: Math.round(process.uptime()),
    memoryMb: memMb,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/scenarios', (_req, res) => {
  res.json({ scenarios: SERVER_SCENARIOS });
});

app.get('/api/layouts', (req, res) => {
  const resolved = resolveWorkspaceId(req);
  if (!resolved.ok) {
    res.status(400).json({ error: 'Invalid workspace identifier' });
    return;
  }
  const { layoutFile } = getWorkspacePaths(resolved.wsId);
  try {
    if (fs.existsSync(layoutFile)) {
      const raw = fs.readFileSync(layoutFile, 'utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.json(JSON.parse(raw));
      return;
    }
  } catch (err) {
    console.warn('[express] Failed reading saved blueprint:', err);
  }
  res.json({ blueprint: null, savedAt: null });
});

app.post('/api/layouts', (req, res) => {
  const resolved = resolveWorkspaceId(req);
  if (!resolved.ok) {
    res.status(400).json({ error: 'Invalid workspace identifier' });
    return;
  }
  const { wsId } = resolved;
  const { layoutFile } = getWorkspacePaths(wsId);
  const { blueprint, stats } = req.body ?? {};
  if (
    !blueprint ||
    !Array.isArray(blueprint.nodes) ||
    !Array.isArray(blueprint.links) ||
    blueprint.nodes.length > MAX_BLUEPRINT_NODES ||
    blueprint.links.length > MAX_BLUEPRINT_LINKS
  ) {
    res.status(400).json({
      error: `Valid blueprint required (max ${MAX_BLUEPRINT_NODES} parts, ${MAX_BLUEPRINT_LINKS} wires).`,
    });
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
    pruneOldWorkspaceFiles();
    if (stats && typeof stats === 'object') {
      const list = telemetryByWorkspace.get(wsId) ?? [];
      list.unshift({ recordedAt: payload.savedAt, stats });
      if (list.length > 20) list.pop();
      telemetryByWorkspace.set(wsId, list);
      if (telemetryByWorkspace.size > MAX_WORKSPACE_FILES) {
        const firstKey = telemetryByWorkspace.keys().next().value;
        if (firstKey) telemetryByWorkspace.delete(firstKey);
      }
    }
    res.json({ ok: true, workspace: wsId, savedAt: payload.savedAt });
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
      traceId: typeof traceId === 'string' ? traceId.slice(0, 64) : 'express-echo',
      method: typeof method === 'string' ? method.slice(0, 12) : 'GET',
      path: typeof reqPath === 'string' ? reqPath.slice(0, 128) : '/',
      serverLatencyMs: Math.round(performance.now() - started),
      handledBy: 'express-backend',
    });
  }, jitterMs);
});

app.get('/api/telemetry', (req, res) => {
  const resolved = resolveWorkspaceId(req);
  if (!resolved.ok) {
    res.status(400).json({ error: 'Invalid workspace identifier' });
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json({ snapshots: telemetryByWorkspace.get(resolved.wsId) ?? [] });
});

// Isolated per-workspace .sqlite binary persistence with SQLite header validation
app.get('/api/save-db', (req, res) => {
  const resolved = resolveWorkspaceId(req);
  if (!resolved.ok) {
    res.status(400).json({ error: 'Invalid workspace identifier' });
    return;
  }
  const { saveDbFile } = getWorkspacePaths(resolved.wsId);
  try {
    if (fs.existsSync(saveDbFile)) {
      res.setHeader('Content-Type', 'application/x-sqlite3');
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(saveDbFile);
      return;
    }
  } catch (err) {
    console.warn('[express] Failed reading save DB:', err);
  }
  res.status(200).setHeader('X-LSSLSI-Empty', '1').setHeader('Cache-Control', 'no-store').end();
});

app.post('/api/save-db', express.raw({ type: 'application/octet-stream', limit: '4mb' }), (req, res) => {
  const resolved = resolveWorkspaceId(req);
  if (!resolved.ok) {
    res.status(400).json({ error: 'Invalid workspace identifier' });
    return;
  }
  const { wsId } = resolved;
  const { saveDbFile } = getWorkspacePaths(wsId);
  try {
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length < 100 || !body.subarray(0, 16).equals(SQLITE_MAGIC)) {
      res.status(400).json({ error: 'Valid SQLite 3 binary file is required' });
      return;
    }
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(saveDbFile, body);
    pruneOldWorkspaceFiles();
    res.json({ ok: true, workspace: wsId, bytes: body.length, savedAt: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed saving .sqlite file' });
  }
});

// Serve built Vite frontend in production mode with smart browser caching
const distDir = path.join(rootDir, 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.wasm')) {
          res.setHeader('Content-Type', 'application/wasm');
          res.setHeader('Cache-Control', 'public, max-age=604800');
        } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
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
