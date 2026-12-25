import type { AppMode, BlueprintData, LinkKind, NodeKind, PortName, SimLink, SpriteNode } from '../types/simulation';

export const MAX_BLUEPRINT_NODES = 60;
export const MAX_BLUEPRINT_LINKS = 120;
const MAX_HASH_CHARS = 36_000;

const VALID_MODES = new Set<AppMode>(['v1_scenarios', 'v2_builder', 'v3_challenges']);

const VALID_NODE_KINDS = new Set<NodeKind>([
  'client',
  'cron',
  'gateway',
  'auth',
  'cache',
  'router',
  'loadbalancer',
  'breaker',
  'serverless',
  'server',
  'queue',
  'dlq',
  'sqlite_primary',
  'sqlite_replica',
  'blob',
]);

const VALID_PORTS = new Set<PortName>(['out', 'get', 'post', 'job', 'blob', 'miss', 'wal', 'dlq']);

const VALID_LINK_KINDS = new Set<LinkKind>([
  'http',
  'cache',
  'compute',
  'sql_read',
  'sql_write',
  'wal',
  'queue',
  'dlq',
  'custom',
]);

const CANONICAL_FIXED_COST: Record<NodeKind, number> = {
  client: 0,
  cron: 1,
  gateway: 4,
  auth: 5,
  cache: 12,
  router: 2,
  loadbalancer: 8,
  breaker: 2,
  serverless: 0,
  server: 28,
  queue: 4,
  dlq: 2,
  sqlite_primary: 15,
  sqlite_replica: 9,
  blob: 3,
};

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanText(val: unknown, maxLen: number, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function safeId(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const cleaned = val.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (!cleaned || cleaned === '__proto__' || cleaned === 'constructor' || cleaned === 'prototype') {
    return fallback;
  }
  return cleaned;
}

/**
 * Strict blueprint sanitizer for untrusted JSON imports, `#bp=` share URLs, and SQLite save slots.
 * Prevents prototype pollution, DoS node/link bombs, NaN coordinates, invalid kinds, and cost tampering.
 */
export function sanitizeBlueprint(raw: unknown): BlueprintData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawNodes = Array.isArray(obj.nodes) ? obj.nodes : Array.isArray(obj.n) ? obj.n : null;
  const rawLinks = Array.isArray(obj.links) ? obj.links : Array.isArray(obj.l) ? obj.l : null;
  if (!rawNodes || !rawLinks) return null;

  const modeCandidate = (obj.mode ?? obj.m) as AppMode;
  const mode: AppMode = VALID_MODES.has(modeCandidate) ? modeCandidate : 'v2_builder';
  const activeScenario = cleanText(obj.activeScenario ?? obj.s, 48, 'blank_builder');

  const seenNodeIds = new Set<string>();
  const nodes: SpriteNode[] = [];

  for (let i = 0; i < Math.min(rawNodes.length, MAX_BLUEPRINT_NODES); i++) {
    const item = rawNodes[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const kind = rec.kind as NodeKind;
    if (!VALID_NODE_KINDS.has(kind)) continue;

    let id = safeId(rec.id, `${kind}-${i + 1}`);
    if (seenNodeIds.has(id)) id = `${id}-${i + 1}`;
    seenNodeIds.add(id);

    const node: SpriteNode = {
      id,
      kind,
      label: cleanText(rec.label, 36, kind.toUpperCase()),
      subtitle: cleanText(rec.subtitle, 44, ''),
      x: Math.round(clampNum(rec.x, -400, 2000, 240 + (i % 4) * 190)),
      y: Math.round(clampNum(rec.y, -250, 1300, 200 + Math.floor(i / 4) * 170)),
      enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
      activityFlashMs: 0,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: clampNum(rec.avgLatencyMs, 0, 10_000, 10),
      // Always enforce canonical fixed monthly cost by node kind (prevents cost-meter tampering!)
      fixedMonthlyUsd: CANONICAL_FIXED_COST[kind],
      usageUnits: 0,
    };

    if (kind === 'client') {
      const c = (rec.client ?? {}) as Record<string, unknown>;
      node.client = {
        unauthRate: clampNum(c.unauthRate, 0, 0.9, 0),
        blobRate: clampNum(c.blobRate, 0, 0.9, 0),
      };
    } else if (kind === 'cron') {
      const c = (rec.cron ?? {}) as Record<string, unknown>;
      const jk = c.jobKind === 'read' || c.jobKind === 'write' || c.jobKind === 'async' ? c.jobKind : 'async';
      node.cron = {
        intervalMs: clampNum(c.intervalMs, 1500, 30_000, 4000),
        timerMs: 0,
        jobKind: jk,
        runsCount: 0,
      };
    } else if (kind === 'gateway') {
      const g = (rec.gateway ?? {}) as Record<string, unknown>;
      const maxTokens = Math.round(clampNum(g.maxTokens, 1, 50, 14));
      node.gateway = {
        tokens: maxTokens,
        maxTokens,
        refillPerSec: clampNum(g.refillPerSec, 0.5, 25, 4),
        blockedCount: 0,
      };
    } else if (kind === 'auth') {
      const a = (rec.auth ?? {}) as Record<string, unknown>;
      node.auth = {
        requireJwt: typeof a.requireJwt === 'boolean' ? a.requireJwt : true,
        tokenTtlSec: clampNum(a.tokenTtlSec, 60, 86_400, 3600),
        rejectedCount: 0,
        verifiedCount: 0,
      };
    } else if (kind === 'cache') {
      const c = (rec.cache ?? {}) as Record<string, unknown>;
      node.cache = {
        enabled: typeof c.enabled === 'boolean' ? c.enabled : true,
        defaultTtlMs: clampNum(c.defaultTtlMs, 2000, 60_000, 12_000),
        maxEntries: Math.round(clampNum(c.maxEntries, 2, 100, 12)),
        hits: 0,
        misses: 0,
        invalidateOnWrite: typeof c.invalidateOnWrite === 'boolean' ? c.invalidateOnWrite : true,
        entries: [],
      };
    } else if (kind === 'router') {
      const r = (rec.router ?? {}) as Record<string, unknown>;
      node.router = {
        mode: r.mode === 'broadcast' ? 'broadcast' : 'smart_method',
        routedReads: 0,
        routedWrites: 0,
        routedAsync: 0,
      };
    } else if (kind === 'loadbalancer') {
      const lb = (rec.loadBalancer ?? {}) as Record<string, unknown>;
      node.loadBalancer = {
        strategy: lb.strategy === 'least_busy' ? 'least_busy' : 'round_robin',
        rrIndex: 0,
        routedCounts: {},
      };
    } else if (kind === 'breaker') {
      const b = (rec.breaker ?? {}) as Record<string, unknown>;
      node.breaker = {
        state: 'closed',
        failureThreshold: Math.round(clampNum(b.failureThreshold, 1, 10, 3)),
        recentFailures: 0,
        cooldownMs: clampNum(b.cooldownMs, 2000, 30_000, 5000),
        cooldownRemainingMs: 0,
        maxRetries: Math.round(clampNum(b.maxRetries, 0, 3, 1)),
        trippedCount: 0,
      };
    } else if (kind === 'serverless') {
      const s = (rec.serverless ?? {}) as Record<string, unknown>;
      node.serverless = {
        state: 'sleeping',
        coldStartMs: clampNum(s.coldStartMs, 200, 4000, 900),
        bootRemainingMs: 0,
        idleTimeoutMs: clampNum(s.idleTimeoutMs, 3000, 60_000, 10_000),
        idleRemainingMs: 0,
        execRemainingMs: 0,
        activeRequests: 0,
        maxConcurrency: Math.round(clampNum(s.maxConcurrency, 1, 16, 4)),
        throttledCount: 0,
        coldStartCount: 0,
        warmHitCount: 0,
        memoryMb: Math.round(clampNum(s.memoryMb, 64, 2048, 128)),
        region: cleanText(s.region, 20, 'US-East'),
      };
    } else if (kind === 'server') {
      const s = (rec.server ?? {}) as Record<string, unknown>;
      const instanceSize = s.instanceSize === 'large' || s.instanceSize === 'medium' ? s.instanceSize : 'small';
      const defaultConc = instanceSize === 'large' ? 14 : instanceSize === 'medium' ? 8 : 4;
      node.server = {
        maxConcurrency: defaultConc,
        activeRequests: 0,
        cpuPct: 8,
        crashedMs: 0,
        crashCount: 0,
        execMs: clampNum(s.execMs, 150, 2000, 360),
        instanceSize,
      };
    } else if (kind === 'queue') {
      const q = (rec.queue ?? {}) as Record<string, unknown>;
      node.queue = {
        maxCapacity: Math.round(clampNum(q.maxCapacity, 2, 40, 8)),
        processingRateMs: clampNum(q.processingRateMs, 250, 5000, 900),
        processTimerMs: 0,
        pending: [],
        dlq: [],
        processedCount: 0,
        droppedCount: 0,
        failNextAsPoison: false,
      };
    } else if (kind === 'dlq') {
      node.dlq = { messages: [], replayedCount: 0 };
    } else if (kind === 'sqlite_primary') {
      const sp = (rec.sqlitePrimary ?? {}) as Record<string, unknown>;
      node.sqlitePrimary = {
        journalMode: sp.journalMode === 'DELETE' ? 'DELETE' : 'WAL',
        busyTimeoutMs: clampNum(sp.busyTimeoutMs, 0, 5000, 450),
        writeLockMs: 0,
        writeLockHolder: null,
        waitingLockCount: 0,
        contentionCount: 0,
        busyFailures: 0,
        walFrames: [],
        checkpointThreshold: Math.round(clampNum(sp.checkpointThreshold, 2, 20, 5)),
        checkpointsDone: 0,
        totalReads: 0,
        totalWrites: 0,
        lastSql: 'SELECT * FROM orders LIMIT 5;',
      };
    } else if (kind === 'sqlite_replica') {
      const sr = (rec.sqliteReplica ?? {}) as Record<string, unknown>;
      node.sqliteReplica = {
        region: cleanText(sr.region, 24, 'Edge Copy'),
        partitioned: typeof sr.partitioned === 'boolean' ? sr.partitioned : false,
        replicationLagMs: clampNum(sr.replicationLagMs, 200, 5000, 750),
        syncedFrameId: 0,
        pendingFrames: [],
        totalReads: 0,
        staleReads: 0,
        readonlyCrashes: 0,
        lastSyncAt: null,
      };
    } else if (kind === 'blob') {
      const b = (rec.blob ?? {}) as Record<string, unknown>;
      node.blob = {
        storedFiles: Math.round(clampNum(b.storedFiles, 0, 10_000, 2)),
        totalMb: clampNum(b.totalMb, 0, 500, 14.5),
        latencyMs: clampNum(b.latencyMs, 20, 1000, 120),
        maxMb: 500,
      };
    }

    nodes.push(node);
  }

  const seenLinks = new Set<string>();
  const links: SimLink[] = [];

  for (let i = 0; i < Math.min(rawLinks.length, MAX_BLUEPRINT_LINKS); i++) {
    const item = rawLinks[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const from = safeId(rec.from, '');
    const to = safeId(rec.to, '');
    if (!from || !to || from === to || !seenNodeIds.has(from) || !seenNodeIds.has(to)) continue;

    const fromPort = VALID_PORTS.has(rec.fromPort as PortName) ? (rec.fromPort as PortName) : 'out';
    const dedupeKey = `${from}::${fromPort}::${to}`;
    if (seenLinks.has(dedupeKey)) continue;
    seenLinks.add(dedupeKey);

    const kind = VALID_LINK_KINDS.has(rec.kind as LinkKind) ? (rec.kind as LinkKind) : 'http';
    const label = typeof rec.label === 'string' ? cleanText(rec.label, 24, '') : undefined;

    links.push({
      id: safeId(rec.id, `link-${i + 1}`),
      from,
      to,
      fromPort,
      kind,
      label: label || undefined,
      dashed: typeof rec.dashed === 'boolean' ? rec.dashed : undefined,
    });
  }

  return {
    version: 3,
    mode,
    activeScenario,
    nodes,
    links,
    savedAt: typeof obj.savedAt === 'string' ? cleanText(obj.savedAt, 40, new Date().toISOString()) : new Date().toISOString(),
  };
}

/**
 * Compact URL-safe encoder/decoder so any custom backend architecture can be shared via `#bp=...` URL!
 */
export function encodeBlueprintToHash(bp: BlueprintData): string {
  const safe = sanitizeBlueprint(bp) ?? bp;
  const compact = {
    v: 3,
    m: safe.mode,
    s: safe.activeScenario,
    n: safe.nodes.map((n) => ({
      id: n.id,
      kind: n.kind,
      label: n.label,
      subtitle: n.subtitle,
      x: n.x,
      y: n.y,
      enabled: n.enabled,
      client: n.client,
      cron: n.cron,
      gateway: n.gateway ? { ...n.gateway, tokens: n.gateway.maxTokens, blockedCount: 0 } : undefined,
      auth: n.auth ? { ...n.auth, rejectedCount: 0, verifiedCount: 0 } : undefined,
      cache: n.cache ? { ...n.cache, hits: 0, misses: 0, entries: [] } : undefined,
      router: n.router ? { ...n.router, routedReads: 0, routedWrites: 0, routedAsync: 0 } : undefined,
      loadBalancer: n.loadBalancer ? { ...n.loadBalancer, rrIndex: 0, routedCounts: {} } : undefined,
      breaker: n.breaker ? { ...n.breaker, state: 'closed', recentFailures: 0, cooldownRemainingMs: 0, trippedCount: 0 } : undefined,
      serverless: n.serverless
        ? { ...n.serverless, state: 'sleeping', bootRemainingMs: 0, idleRemainingMs: 0, execRemainingMs: 0, activeRequests: 0 }
        : undefined,
      server: n.server ? { ...n.server, activeRequests: 0, cpuPct: 8, crashedMs: 0 } : undefined,
      queue: n.queue ? { ...n.queue, processTimerMs: 0, pending: [], dlq: [] } : undefined,
      dlq: n.dlq ? { messages: [], replayedCount: 0 } : undefined,
      sqlitePrimary: n.sqlitePrimary
        ? { ...n.sqlitePrimary, writeLockMs: 0, writeLockHolder: null, waitingLockCount: 0, walFrames: [] }
        : undefined,
      sqliteReplica: n.sqliteReplica
        ? { ...n.sqliteReplica, pendingFrames: [], syncedFrameId: 0, lastSyncAt: null }
        : undefined,
      blob: n.blob,
    })),
    l: safe.links,
  };

  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBlueprintFromHash(hash: string): BlueprintData | null {
  try {
    if (!hash || hash.length > MAX_HASH_CHARS) return null;
    const match = hash.match(/bp=([A-Za-z0-9_-]+)/);
    if (!match || match[1].length > MAX_HASH_CHARS) return null;
    let b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    return sanitizeBlueprint(parsed);
  } catch {
    return null;
  }
}

export function buildShareUrl(bp: BlueprintData): string {
  const encoded = encodeBlueprintToHash(bp);
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#bp=${encoded}`;
}
