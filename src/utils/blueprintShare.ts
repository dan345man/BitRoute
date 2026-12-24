import type { BlueprintData } from '../types/simulation';

/**
 * Compact URL-safe encoder/decoder so any custom backend architecture can be shared via `#bp=...` URL!
 */
export function encodeBlueprintToHash(bp: BlueprintData): string {
  const compact = {
    v: 3,
    m: bp.mode,
    s: bp.activeScenario,
    n: bp.nodes.map((n) => ({
      id: n.id,
      kind: n.kind,
      label: n.label,
      subtitle: n.subtitle,
      x: n.x,
      y: n.y,
      enabled: n.enabled,
      fixedMonthlyUsd: n.fixedMonthlyUsd,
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
    l: bp.links,
  };

  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBlueprintFromHash(hash: string): BlueprintData | null {
  try {
    const match = hash.match(/bp=([A-Za-z0-9_-]+)/);
    if (!match) return null;
    let b64 = match[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes));
    if (!parsed || !Array.isArray(parsed.n) || !Array.isArray(parsed.l)) return null;

    return {
      version: 3,
      mode: parsed.m ?? 'v2_builder',
      activeScenario: parsed.s ?? 'blank_builder',
      nodes: parsed.n.map((n: Record<string, unknown>) => ({
        activityFlashMs: 0,
        errorFlashMs: 0,
        requestsHandled: 0,
        errorsCount: 0,
        avgLatencyMs: 10,
        usageUnits: 0,
        ...n,
      })),
      links: parsed.l,
      savedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function buildShareUrl(bp: BlueprintData): string {
  const encoded = encodeBlueprintToHash(bp);
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#bp=${encoded}`;
}
