import type {
  AppMode,
  CloudCostSummary,
  CostBreakdownItem,
  IncidentCode,
  IncidentRecord,
  LinkKind,
  NodeKind,
  PacketKind,
  QueueMessage,
  ScenarioPreset,
  SimLink,
  SimPacket,
  SimulationSnapshot,
  SpriteNode,
  TraceEvent,
  WalFrame,
} from '../types/simulation';
import { sqliteEngine } from './sqliteEngine';

const SAMPLE_USERS = ['ada_dev', 'linus_edge', 'grace_sql', 'alan_fn', 'margaret_io', 'ken_ops'];
const SAMPLE_ITEMS = [
  { item: 'Edge Worker Pack', cents: 2900 },
  { item: 'SQLite WAL Turbo', cents: 4900 },
  { item: 'Global Read Replica', cents: 1900 },
  { item: 'Zero-Cold Container', cents: 3500 },
  { item: 'KV Cache Boost', cents: 1500 },
  { item: 'Async Queue Lane', cents: 2200 },
];
const SAMPLE_TOPICS = ['order.receipt', 'audit.log', 'webhook.dispatch', 'analytics.rollup'];

export const DEFAULT_SCENARIOS: ScenarioPreset[] = [
  {
    id: 'sandbox',
    name: 'Open Sandbox (Full Stack)',
    badge: 'V1 LAB',
    description: 'All 9 classic computers active & editable. Add parts, cut wires, or rewire freely.',
    stepsHint: 'Click any sprite to inspect, hover/click wires to explain or cut, or drag new pieces from the Toolbox.',
  },
  {
    id: 'cold_start_storm',
    name: 'Cold Start Storm',
    badge: 'SERVERLESS',
    description: 'Puts serverless nodes to sleep, bypasses cache, and fires a burst to show cold-start boot latency.',
    stepsHint: 'Compare sleeping Serverless ($0 idle) against dragging an Always-On Server ($28/mo, 0ms boot)!',
  },
  {
    id: 'sqlite_wal_sync',
    name: 'SQLite WAL & Edge Partition',
    badge: 'SQLITE WASM',
    description: 'Partitions Edge Replica, runs live SQL writes on Primary, then heals so WAL frames fly across.',
    stepsHint: 'Compare real table rows on Primary vs Replica before and after healing!',
  },
  {
    id: 'rate_limit_cache',
    name: 'Rate Limit & Cache Shield',
    badge: 'EDGE + CACHE',
    description: 'Tightens API Gateway bucket to 5 tokens & warms Edge Cache so hits skip SQLite while bursts hit 429.',
    stepsHint: 'Inspect Edge Cache for TTL countdown bars and API Gateway for token drops.',
  },
  {
    id: 'queue_dlq_spike',
    name: 'Async Queue & Poison Pill',
    badge: 'MESSAGING',
    description: 'Pushes async jobs + a poison pill into Message Queue so retries fail into the DLQ.',
    stepsHint: 'Click Async Queue (or wire a standalone DLQ part!) and hit Fix & Replay.',
  },
];

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

const FIXED_MONTHLY_COST: Record<NodeKind, number> = {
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

const USAGE_COST_PER_UNIT: Record<NodeKind, number> = {
  client: 0,
  cron: 0.02,
  gateway: 0.03,
  auth: 0.04,
  cache: 0.01,
  router: 0.01,
  loadbalancer: 0.02,
  breaker: 0.01,
  serverless: 0.12,
  server: 0,
  queue: 0.03,
  dlq: 0.01,
  sqlite_primary: 0.08,
  sqlite_replica: 0.02,
  blob: 0.05,
};

export function createNodeTemplate(kind: NodeKind, index: number, x: number, y: number, customId?: string): SpriteNode {
  const base: SpriteNode = {
    id: customId ?? `${kind}-${uid('n').slice(-4)}`,
    kind,
    label: kind.toUpperCase(),
    subtitle: '',
    x: Math.max(70, Math.min(1130, Math.round(x))),
    y: Math.max(70, Math.min(635, Math.round(y))),
    enabled: true,
    activityFlashMs: 220,
    errorFlashMs: 0,
    requestsHandled: 0,
    errorsCount: 0,
    avgLatencyMs: 10,
    fixedMonthlyUsd: FIXED_MONTHLY_COST[kind],
    usageUnits: 0,
  };

  switch (kind) {
    case 'client':
      return {
        ...base,
        label: index === 1 ? 'CLIENT APP' : `CLIENT #${index}`,
        subtitle: 'Traffic Generator',
        avgLatencyMs: 0,
        client: { unauthRate: 0, blobRate: 0 },
      };
    case 'cron':
      return {
        ...base,
        label: index === 1 ? 'CRON SCHEDULER' : `CRON #${index}`,
        subtitle: 'Every 4s · Job',
        cron: { intervalMs: 4000, timerMs: 0, jobKind: 'async', runsCount: 0 },
      };
    case 'gateway':
      return {
        ...base,
        label: index === 1 ? 'API GATEWAY' : `GATEWAY #${index}`,
        subtitle: 'Token Bucket Limiter',
        avgLatencyMs: 12,
        gateway: { tokens: 14, maxTokens: 14, refillPerSec: 4, blockedCount: 0 },
      };
    case 'auth':
      return {
        ...base,
        label: index === 1 ? 'AUTH / JWT' : `AUTH #${index}`,
        subtitle: 'Token Verifier',
        avgLatencyMs: 15,
        auth: { requireJwt: true, tokenTtlSec: 3600, rejectedCount: 0, verifiedCount: 0 },
      };
    case 'cache':
      return {
        ...base,
        label: index === 1 ? 'EDGE CACHE' : `CACHE #${index}`,
        subtitle: 'KV TTL Store',
        avgLatencyMs: 6,
        cache: {
          enabled: true,
          defaultTtlMs: 12000,
          maxEntries: 12,
          hits: 0,
          misses: 0,
          invalidateOnWrite: true,
          entries: [],
        },
      };
    case 'router':
      return {
        ...base,
        label: index === 1 ? 'PATH ROUTER' : `ROUTER #${index}`,
        subtitle: 'Splits GET/POST/Job',
        avgLatencyMs: 5,
        router: { mode: 'smart_method', routedReads: 0, routedWrites: 0, routedAsync: 0 },
      };
    case 'loadbalancer':
      return {
        ...base,
        label: index === 1 ? 'LOAD BALANCER' : `LB #${index}`,
        subtitle: 'L7 Router',
        avgLatencyMs: 8,
        loadBalancer: { strategy: 'round_robin', rrIndex: 0, routedCounts: {} },
      };
    case 'breaker':
      return {
        ...base,
        label: index === 1 ? 'CIRCUIT BREAKER' : `BREAKER #${index}`,
        subtitle: 'Trips OPEN on Err',
        avgLatencyMs: 6,
        breaker: {
          state: 'closed',
          failureThreshold: 3,
          recentFailures: 0,
          cooldownMs: 5000,
          cooldownRemainingMs: 0,
          maxRetries: 1,
          trippedCount: 0,
        },
      };
    case 'serverless': {
      const regions = ['us-east', 'eu-west', 'ap-south', 'sa-east'];
      const reg = regions[(index - 1) % regions.length];
      return {
        ...base,
        label: `FN WORKER #${index}`,
        subtitle: `${reg} · 128MB`,
        avgLatencyMs: 45,
        serverless: {
          state: 'sleeping',
          coldStartMs: 900 + ((index - 1) % 3) * 150,
          bootRemainingMs: 0,
          idleTimeoutMs: 10000,
          idleRemainingMs: 0,
          execRemainingMs: 0,
          activeRequests: 0,
          maxConcurrency: 3,
          coldStartCount: 0,
          warmHitCount: 0,
          memoryMb: 128,
          region: reg,
        },
      };
    }
    case 'server':
      return {
        ...base,
        label: `SERVER #${index}`,
        subtitle: 'Always-On · 0ms Boot',
        avgLatencyMs: 24,
        server: {
          maxConcurrency: 4,
          activeRequests: 0,
          cpuPct: 8,
          crashedMs: 0,
          crashCount: 0,
          execMs: 360,
          instanceSize: 'small',
        },
      };
    case 'queue':
      return {
        ...base,
        label: index === 1 ? 'ASYNC QUEUE' : `QUEUE #${index}`,
        subtitle: 'FIFO + Retries',
        avgLatencyMs: 120,
        queue: {
          maxCapacity: 8,
          processingRateMs: 900,
          processTimerMs: 0,
          pending: [],
          dlq: [],
          processedCount: 0,
          droppedCount: 0,
          failNextAsPoison: false,
        },
      };
    case 'dlq':
      return {
        ...base,
        label: index === 1 ? 'DEAD-LETTER Q' : `DLQ #${index}`,
        subtitle: 'Poison Quarantine',
        avgLatencyMs: 10,
        dlq: { messages: [], replayedCount: 0 },
      };
    case 'sqlite_primary':
      return {
        ...base,
        label: index === 1 ? 'SQLITE PRIMARY' : `PRIMARY #${index}`,
        subtitle: 'WASM · WAL Mode',
        avgLatencyMs: 14,
        sqlitePrimary: {
          journalMode: 'WAL',
          writeLockMs: 0,
          writeLockHolder: null,
          contentionCount: 0,
          walFrames: [],
          checkpointThreshold: 5,
          checkpointsDone: 0,
          totalReads: 0,
          totalWrites: 0,
          lastSql: 'SELECT * FROM orders LIMIT 5;',
        },
      };
    case 'sqlite_replica':
      return {
        ...base,
        label: index === 1 ? 'SQLITE REPLICA' : `REPLICA #${index}`,
        subtitle: 'WASM · Edge Read',
        avgLatencyMs: 9,
        sqliteReplica: {
          region: 'ap-edge',
          partitioned: false,
          replicationLagMs: 750,
          syncedFrameId: 0,
          pendingFrames: [],
          totalReads: 0,
          staleReads: 0,
          readonlyCrashes: 0,
          lastSyncAt: null,
        },
      };
    case 'blob':
      return {
        ...base,
        label: index === 1 ? 'BLOB STORAGE' : `BLOB #${index}`,
        subtitle: 'S3 / R2 Files',
        avgLatencyMs: 85,
        blob: { storedFiles: 2, totalMb: 14.5, latencyMs: 120, maxMb: 500 },
      };
  }
}

function inferLinkMeta(from: SpriteNode, to: SpriteNode): { kind: LinkKind; label: string; dashed?: boolean } {
  if (from.kind === 'sqlite_primary' && to.kind === 'sqlite_replica') {
    return { kind: 'wal', label: 'WAL Sync', dashed: true };
  }
  if (from.kind === 'queue' && to.kind === 'dlq') {
    return { kind: 'dlq', label: 'DLQ Overflow', dashed: true };
  }
  if (to.kind === 'cache') {
    return { kind: 'cache', label: 'Cache Lookup' };
  }
  if (from.kind === 'cache') {
    return { kind: 'cache', label: 'Cache Miss', dashed: true };
  }
  if (to.kind === 'queue') {
    return { kind: 'queue', label: 'Async Job', dashed: true };
  }
  if (to.kind === 'sqlite_primary') {
    return { kind: 'sql_write', label: from.kind === 'queue' ? 'Batch Write' : 'SQL Write', dashed: from.kind === 'queue' };
  }
  if (to.kind === 'sqlite_replica') {
    return { kind: 'sql_read', label: 'SQL Read', dashed: true };
  }
  if (to.kind === 'serverless' || to.kind === 'server') {
    return { kind: 'compute', label: '' };
  }
  if (from.kind === 'client' || from.kind === 'cron') {
    return { kind: 'http', label: from.kind === 'cron' ? 'Cron Tick' : 'HTTPS' };
  }
  return { kind: 'http', label: 'Forward' };
}

function createV1NodesAndLinks(): { nodes: SpriteNode[]; links: SimLink[] } {
  const nodes: SpriteNode[] = [
    createNodeTemplate('client', 1, 92, 330, 'client-1'),
    createNodeTemplate('gateway', 1, 295, 330, 'gateway-1'),
    createNodeTemplate('cache', 1, 520, 135, 'cache-1'),
    createNodeTemplate('loadbalancer', 1, 520, 330, 'lb-1'),
    createNodeTemplate('serverless', 1, 755, 195, 'fn-1'),
    createNodeTemplate('serverless', 2, 755, 415, 'fn-2'),
    createNodeTemplate('queue', 1, 520, 555, 'queue-1'),
    createNodeTemplate('sqlite_primary', 1, 1035, 225, 'sqlite-primary'),
    createNodeTemplate('sqlite_replica', 1, 1035, 470, 'sqlite-replica'),
  ];

  const links: SimLink[] = [
    { id: 'l-c-g', from: 'client-1', to: 'gateway-1', label: 'HTTPS', kind: 'http' },
    { id: 'l-g-cache', from: 'gateway-1', to: 'cache-1', label: 'GET Lookup', kind: 'cache' },
    { id: 'l-cache-lb', from: 'cache-1', to: 'lb-1', label: 'Cache Miss', kind: 'cache', dashed: true },
    { id: 'l-g-lb', from: 'gateway-1', to: 'lb-1', label: 'Write / Bypass', kind: 'http' },
    { id: 'l-g-q', from: 'gateway-1', to: 'queue-1', label: 'Async Job', kind: 'queue', dashed: true },
    { id: 'l-q-db', from: 'queue-1', to: 'sqlite-primary', label: 'Batch Write', kind: 'sql_write', dashed: true },
    { id: 'l-db-rep', from: 'sqlite-primary', to: 'sqlite-replica', label: 'WAL Sync', kind: 'wal', dashed: true },
    { id: 'l-lb-fn1', from: 'lb-1', to: 'fn-1', kind: 'compute' },
    { id: 'l-lb-fn2', from: 'lb-1', to: 'fn-2', kind: 'compute' },
    { id: 'l-fn1-pri', from: 'fn-1', to: 'sqlite-primary', kind: 'sql_write' },
    { id: 'l-fn1-rep', from: 'fn-1', to: 'sqlite-replica', kind: 'sql_read', dashed: true },
    { id: 'l-fn2-pri', from: 'fn-2', to: 'sqlite-primary', kind: 'sql_write' },
    { id: 'l-fn2-rep', from: 'fn-2', to: 'sqlite-replica', kind: 'sql_read', dashed: true },
  ];

  return { nodes, links };
}

export class SimulationEngine {
  private mode: AppMode = 'v1_scenarios';
  private nodes: SpriteNode[] = [];
  private links: SimLink[] = [];
  private packets: SimPacket[] = [];
  private events: TraceEvent[] = [];
  private incidents: IncidentRecord[] = [];
  private running = true;
  private speed = 1;
  private simTimeMs = 0;
  private autoTrafficRps = 0;
  private autoTrafficAccMs = 0;
  private readWriteRatio = 0.65;
  private useExpressBridge = false;
  private expressOnline = false;
  private activeScenario = 'sandbox';
  private nextWalFrameId = 1;
  private pendingBootPackets: Map<string, SimPacket[]> = new Map();
  private serverActiveTimers: Map<string, number[]> = new Map();
  private listeners: Set<(snap: SimulationSnapshot) => void> = new Set();
  private stats = {
    totalRequests: 0,
    okResponses: 0,
    rateLimited: 0,
    authDenied: 0,
    errors: 0,
    crashes: 0,
    cacheHits: 0,
    cacheMisses: 0,
    coldStarts: 0,
    warmInvocations: 0,
    sqlReads: 0,
    sqlWrites: 0,
    walFramesSynced: 0,
  };

  constructor() {
    const v1 = createV1NodesAndLinks();
    this.nodes = v1.nodes;
    this.links = v1.links;
    this.log('system', 'SIM ENGINE', 'info', 'Backend Builder & Simulator ready! Switch between v1 Scenarios and v2 Blank Builder anytime.');
  }

  subscribe(listener: (snap: SimulationSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) fn(snap);
  }

  private computeCloudCost(): CloudCostSummary {
    let fixedMonthlyUsd = 0;
    let usageMonthlyUsd = 0;
    const items: CostBreakdownItem[] = [];

    for (const n of this.nodes) {
      if (!n.enabled) continue;
      let fixed = n.fixedMonthlyUsd;
      if (n.server) {
        fixed = n.server.instanceSize === 'large' ? 112 : n.server.instanceSize === 'medium' ? 56 : 28;
      }
      const usage = Number((n.usageUnits * USAGE_COST_PER_UNIT[n.kind]).toFixed(2));
      const total = Number((fixed + usage).toFixed(2));
      fixedMonthlyUsd += fixed;
      usageMonthlyUsd += usage;

      if (total > 0 || n.kind === 'serverless') {
        items.push({
          nodeId: n.id,
          label: n.label,
          kind: n.kind,
          fixedUsd: fixed,
          usageUsd: usage,
          totalUsd: total,
          note:
            n.kind === 'serverless'
              ? '$0 idle + pay-per-call'
              : n.kind === 'server'
              ? `24/7 ${n.server?.instanceSize ?? 'small'} VM`
              : `$${fixed}/mo base`,
        });
      }
    }

    return {
      fixedMonthlyUsd: Number(fixedMonthlyUsd.toFixed(2)),
      usageMonthlyUsd: Number(usageMonthlyUsd.toFixed(2)),
      totalMonthlyUsd: Number((fixedMonthlyUsd + usageMonthlyUsd).toFixed(2)),
      items: items.sort((a, b) => b.totalUsd - a.totalUsd),
    };
  }

  getSnapshot(): SimulationSnapshot {
    return {
      mode: this.mode,
      running: this.running,
      speed: this.speed,
      simTimeMs: this.simTimeMs,
      nodes: this.nodes.map((n) => ({
        ...n,
        client: n.client ? { ...n.client } : undefined,
        cron: n.cron ? { ...n.cron } : undefined,
        gateway: n.gateway ? { ...n.gateway } : undefined,
        auth: n.auth ? { ...n.auth } : undefined,
        cache: n.cache ? { ...n.cache, entries: n.cache.entries.map((e) => ({ ...e })) } : undefined,
        router: n.router ? { ...n.router } : undefined,
        loadBalancer: n.loadBalancer
          ? { ...n.loadBalancer, routedCounts: { ...n.loadBalancer.routedCounts } }
          : undefined,
        breaker: n.breaker ? { ...n.breaker } : undefined,
        serverless: n.serverless ? { ...n.serverless } : undefined,
        server: n.server ? { ...n.server } : undefined,
        queue: n.queue
          ? {
              ...n.queue,
              pending: n.queue.pending.map((m) => ({ ...m })),
              dlq: n.queue.dlq.map((m) => ({ ...m })),
            }
          : undefined,
        dlq: n.dlq ? { ...n.dlq, messages: n.dlq.messages.map((m) => ({ ...m })) } : undefined,
        sqlitePrimary: n.sqlitePrimary
          ? { ...n.sqlitePrimary, walFrames: n.sqlitePrimary.walFrames.map((f) => ({ ...f })) }
          : undefined,
        sqliteReplica: n.sqliteReplica
          ? { ...n.sqliteReplica, pendingFrames: n.sqliteReplica.pendingFrames.map((f) => ({ ...f })) }
          : undefined,
        blob: n.blob ? { ...n.blob } : undefined,
      })),
      links: this.links.map((l) => ({ ...l })),
      packets: this.packets.map((p) => ({ ...p })),
      events: this.events.slice(0, 90),
      incidents: this.incidents.slice(0, 15),
      cloudCost: this.computeCloudCost(),
      autoTrafficRps: this.autoTrafficRps,
      readWriteRatio: this.readWriteRatio,
      useExpressBridge: this.useExpressBridge,
      expressOnline: this.expressOnline,
      sqliteReady: sqliteEngine.isReady(),
      activeScenario: this.activeScenario,
      stats: { ...this.stats },
    };
  }

  /* ==================== MODE & BUILDER OPERATIONS ==================== */

  setMode(mode: AppMode): void {
    this.mode = mode;
    this.packets = [];
    this.pendingBootPackets.clear();
    this.serverActiveTimers.clear();
    this.incidents = [];
    this.autoTrafficRps = 0;

    if (mode === 'v2_builder') {
      this.activeScenario = 'blank_builder';
      // Start with a clean blank canvas + 1 Client starter (player can delete it or drag anything!)
      this.nodes = [createNodeTemplate('client', 1, 130, 330, 'client-1')];
      this.links = [];
      this.log(
        'system',
        'V2 BUILDER',
        'info',
        'Blank Canvas ready! Drag backend parts from the left Toolbox and connect OUT → IN ports.'
      );
    } else {
      const v1 = createV1NodesAndLinks();
      this.nodes = v1.nodes;
      this.links = v1.links;
      this.activeScenario = 'sandbox';
      this.log('system', 'V1 CLASSIC LAB', 'info', 'Loaded Classic v1 Full-Stack Lab (still fully editable!).');
    }
    this.emit();
  }

  clearCanvas(): void {
    this.mode = 'v2_builder';
    this.activeScenario = 'blank_builder';
    this.nodes = [];
    this.links = [];
    this.packets = [];
    this.incidents = [];
    this.pendingBootPackets.clear();
    this.serverActiveTimers.clear();
    this.autoTrafficRps = 0;
    this.log('system', 'V2 BUILDER', 'warn', 'Canvas cleared completely! Drag parts from the Toolbox to start building.');
    this.emit();
  }

  addNode(kind: NodeKind, x?: number, y?: number): SpriteNode {
    const existingOfKind = this.nodes.filter((n) => n.kind === kind).length;
    const count = this.nodes.length;
    const defaultX = 240 + ((count * 165) % 820);
    const defaultY = 175 + (Math.floor((count * 165) / 820) % 3) * 185;
    const node = createNodeTemplate(kind, existingOfKind + 1, x ?? defaultX, y ?? defaultY);
    this.nodes.push(node);
    this.log(node.id, node.label, 'success', `Placed ${node.label} on the field. Wire its IN/OUT ports to connect!`);
    this.emit();
    return node;
  }

  removeNode(nodeId: string): void {
    const target = this.getNode(nodeId);
    if (!target) return;
    this.nodes = this.nodes.filter((n) => n.id !== nodeId);
    this.links = this.links.filter((l) => l.from !== nodeId && l.to !== nodeId);
    this.packets = this.packets.filter((p) => p.fromId !== nodeId && p.toId !== nodeId);
    this.pendingBootPackets.delete(nodeId);
    this.serverActiveTimers.delete(nodeId);
    this.log('system', target.label, 'warn', `Removed ${target.label} and its attached wires from the field.`);
    this.emit();
  }

  addLink(fromId: string, toId: string): { ok: boolean; reason?: string; link?: SimLink } {
    if (fromId === toId) {
      return { ok: false, reason: 'Cannot connect a computer directly to itself.' };
    }
    const from = this.getNode(fromId);
    const to = this.getNode(toId);
    if (!from || !to) return { ok: false, reason: 'Node not found.' };

    const exists = this.links.some((l) => l.from === fromId && l.to === toId);
    if (exists) {
      return { ok: false, reason: `${from.label} → ${to.label} is already wired.` };
    }

    const meta = inferLinkMeta(from, to);
    const link: SimLink = {
      id: uid('link'),
      from: fromId,
      to: toId,
      kind: meta.kind,
      label: meta.label || undefined,
      dashed: meta.dashed,
    };
    this.links.push(link);
    this.log(from.id, from.label, 'success', `Wired ${from.label} → ${to.label} (${meta.label || meta.kind})`);
    this.emit();
    return { ok: true, link };
  }

  removeLink(linkId: string): void {
    const link = this.links.find((l) => l.id === linkId);
    if (!link) return;
    const fromLabel = this.getNode(link.from)?.label ?? link.from;
    const toLabel = this.getNode(link.to)?.label ?? link.to;
    this.links = this.links.filter((l) => l.id !== linkId);
    this.log('system', 'WIRING', 'warn', `Cut wire: ${fromLabel} → ${toLabel}`);
    this.emit();
  }

  clearIncidents(): void {
    this.incidents = [];
    this.emit();
  }

  /* ==================== SETTINGS & CONTROLS ==================== */

  setExpressOnline(online: boolean): void {
    this.expressOnline = online;
    this.emit();
  }

  setUseExpressBridge(use: boolean): void {
    this.useExpressBridge = use;
    this.emit();
  }

  setRunning(running: boolean): void {
    this.running = running;
    this.emit();
  }

  setSpeed(speed: number): void {
    this.speed = Math.max(0.25, Math.min(3, speed));
    this.emit();
  }

  setAutoTrafficRps(rps: number): void {
    this.autoTrafficRps = Math.max(0, Math.min(12, rps));
    this.emit();
  }

  setReadWriteRatio(ratio: number): void {
    this.readWriteRatio = Math.max(0, Math.min(1, ratio));
    this.emit();
  }

  moveNode(nodeId: string, x: number, y: number): void {
    const node = this.getNode(nodeId);
    if (!node) return;
    node.x = Math.max(60, Math.min(1140, Math.round(x)));
    node.y = Math.max(65, Math.min(640, Math.round(y)));
    this.emit();
  }

  applyNodePositions(positions: Record<string, { x: number; y: number }>): void {
    for (const [id, pos] of Object.entries(positions)) {
      const node = this.getNode(id);
      if (node) {
        node.x = pos.x;
        node.y = pos.y;
      }
    }
    this.emit();
  }

  toggleNodeEnabled(nodeId: string): void {
    const node = this.getNode(nodeId);
    if (!node) return;
    node.enabled = !node.enabled;
    this.log(node.id, node.label, node.enabled ? 'success' : 'warn', node.enabled ? 'Node brought ONLINE' : 'Node taken OFFLINE');
    this.emit();
  }

  addServerlessWorker(): SpriteNode {
    const existing = this.nodes.filter((n) => n.kind === 'serverless');
    const ySlots = [195, 415, 305, 520];
    const idx = existing.length + 1;
    const node = this.addNode('serverless', 755 + (idx % 2 === 0 ? 15 : -15), ySlots[(idx - 1) % ySlots.length]);

    // Auto-wire nicely if LB + SQLite exist in v1 mode
    const lb = this.nodes.find((n) => n.kind === 'loadbalancer');
    const pri = this.nodes.find((n) => n.kind === 'sqlite_primary');
    const rep = this.nodes.find((n) => n.kind === 'sqlite_replica');
    if (this.mode === 'v1_scenarios') {
      if (lb) this.addLink(lb.id, node.id);
      if (pri) this.addLink(node.id, pri.id);
      if (rep) this.addLink(node.id, rep.id);
    }
    return node;
  }

  updateNodeConfig(nodeId: string, updater: (node: SpriteNode) => void): void {
    const node = this.getNode(nodeId);
    if (!node) return;
    updater(node);
    this.emit();
  }

  forceServerlessState(nodeId: string, target: 'sleeping' | 'warm'): void {
    const node = this.getNode(nodeId);
    if (!node?.serverless) return;
    if (target === 'sleeping') {
      node.serverless.state = 'sleeping';
      node.serverless.bootRemainingMs = 0;
      node.serverless.idleRemainingMs = 0;
      node.serverless.activeRequests = 0;
      this.log(node.id, node.label, 'warn', 'Container evicted to COLD (sleeping)');
    } else {
      node.serverless.state = 'warm';
      node.serverless.bootRemainingMs = 0;
      node.serverless.idleRemainingMs = node.serverless.idleTimeoutMs;
      this.log(node.id, node.label, 'success', 'Container pre-warmed (ready for instant execution)');
    }
    this.emit();
  }

  flushCache(nodeId?: string): void {
    const targets = nodeId
      ? [this.getNode(nodeId)].filter((n): n is SpriteNode => Boolean(n?.cache))
      : this.nodes.filter((n) => n.cache);
    for (const cache of targets) {
      const cleared = cache.cache!.entries.length;
      cache.cache!.entries = [];
      cache.activityFlashMs = 300;
      this.log(cache.id, cache.label, 'warn', `Flushed ${cleared} cached key(s)`);
    }
    this.emit();
  }

  triggerWalCheckpoint(nodeId?: string): void {
    const pri = nodeId ? this.getNode(nodeId) : this.nodes.find((n) => n.sqlitePrimary);
    if (!pri?.sqlitePrimary) return;
    const uncheckpointed = pri.sqlitePrimary.walFrames.filter((f) => !f.checkpointed);
    for (const frame of uncheckpointed) frame.checkpointed = true;
    pri.sqlitePrimary.checkpointsDone++;
    pri.activityFlashMs = 450;
    sqliteEngine.execute(
      'primary',
      `INSERT INTO events (topic, source, payload) VALUES ('wal.checkpoint', 'sqlite-primary', '{"flushed":${uncheckpointed.length}}');`
    );
    this.log(pri.id, pri.label, 'sql', `PRAGMA wal_checkpoint(TRUNCATE) — merged ${uncheckpointed.length} WAL frame(s)`);
    this.emit();
  }

  toggleReplicaPartition(nodeId?: string): void {
    const rep = nodeId ? this.getNode(nodeId) : this.nodes.find((n) => n.sqliteReplica);
    if (!rep?.sqliteReplica) return;
    rep.sqliteReplica.partitioned = !rep.sqliteReplica.partitioned;
    if (rep.sqliteReplica.partitioned) {
      this.log(rep.id, rep.label, 'error', 'Network partition ENABLED — WAL sync paused, reads may be stale!');
    } else {
      const pending = rep.sqliteReplica.pendingFrames.splice(0);
      this.log(rep.id, rep.label, 'success', `Network healed! Catching up ${pending.length} queued WAL frame(s)...`);
      const primaryLink = this.links.find((l) => l.to === rep.id && this.getNode(l.from)?.kind === 'sqlite_primary');
      if (primaryLink) {
        pending.forEach((frame, idx) => {
          this.spawnPacket({
            kind: 'wal_sync',
            label: `WAL #${frame.frameId}`,
            fromId: primaryLink.from,
            toId: rep.id,
            durationMs: Math.max(450, rep.sqliteReplica!.replicationLagMs + idx * 140),
            traceId: uid('wal'),
            hops: 0,
            visitedIds: [primaryLink.from],
            payload: { walFrame: frame, startedAt: this.simTimeMs },
          });
        });
      }
    }
    this.emit();
  }

  replayDlq(nodeId?: string): void {
    const node = nodeId ? this.getNode(nodeId) : this.nodes.find((n) => n.queue || n.dlq);
    if (!node) return;

    if (node.queue && node.queue.dlq.length > 0) {
      const count = node.queue.dlq.length;
      const items = node.queue.dlq.splice(0).map((m) => ({ ...m, attempts: 0, poison: false, errorReason: undefined }));
      node.queue.pending.push(...items);
      node.activityFlashMs = 350;
      this.log(node.id, node.label, 'success', `Replayed ${count} DLQ message(s) back into FIFO queue (poison fixed)`);
      this.emit();
      return;
    }

    if (node.dlq && node.dlq.messages.length > 0) {
      const out = this.getOutgoingLinks(node.id);
      if (out.length === 0) {
        this.recordIncident(
          'DEAD_END_ROUTE',
          'warn',
          node,
          'DLQ has no Replay Target',
          'You clicked Fix & Replay on this Dead-Letter Queue, but its OUT port is not wired to anything.',
          'Wire this DLQ OUT port back to a Message Queue or SQLite Primary to replay fixed jobs.'
        );
        this.emit();
        return;
      }
      const items = node.dlq.messages.splice(0);
      node.dlq.replayedCount += items.length;
      items.forEach((msg, i) => {
        const dest = this.getNode(out[i % out.length].to);
        if (!dest) return;
        this.spawnPacket({
          kind: dest.kind === 'sqlite_primary' ? 'sql_write' : 'http_async',
          label: `REPLAY ${msg.topic.slice(0, 6)}`,
          fromId: node.id,
          toId: dest.id,
          durationMs: 480,
          traceId: uid('replay'),
          hops: 1,
          visitedIds: [node.id],
          payload: {
            sql: msg.sql,
            table: 'events',
            path: `/jobs/${msg.topic}`,
            poison: false,
            hasValidJwt: true,
            authVerified: true,
            passedCompute: true,
            startedAt: this.simTimeMs,
          },
        });
      });
      this.log(node.id, node.label, 'success', `Replayed ${items.length} fixed message(s) from ${node.label}`);
      this.emit();
    }
  }

  triggerCronNow(cronId: string): void {
    const cron = this.getNode(cronId);
    if (!cron?.cron) return;
    this.fireFromCron(cron);
    this.emit();
  }

  runDirectSql(target: 'primary' | 'replica', sql: string) {
    const res = sqliteEngine.execute(target, sql);
    const node = this.nodes.find((n) => (target === 'primary' ? n.kind === 'sqlite_primary' : n.kind === 'sqlite_replica'));
    if (node) {
      node.activityFlashMs = 400;
      if (res.error) node.errorFlashMs = 500;
    }

    const upper = sql.trim().toUpperCase();
    const isWrite =
      upper.startsWith('INSERT') ||
      upper.startsWith('UPDATE') ||
      upper.startsWith('DELETE') ||
      upper.startsWith('CREATE') ||
      upper.startsWith('DROP');

    if (target === 'primary' && isWrite && !res.error && node) {
      this.recordPrimaryWalFrame(node, sql, 'manual');
    }

    this.log(
      node?.id ?? target,
      node?.label ?? target.toUpperCase(),
      res.error ? 'error' : 'sql',
      res.error ? `SQL ERROR: ${res.error}` : `Console SQL (${res.durationMs}ms): ${sql.slice(0, 75)}`
    );
    this.emit();
    return res;
  }

  /* ==================== TRAFFIC GENERATION ==================== */

  sendRequest(options: {
    type: 'read' | 'write' | 'async' | 'blob';
    fromNodeId?: string;
    customSql?: string;
    cacheKey?: string;
    bypassCache?: boolean;
    preferReplica?: boolean;
    poison?: boolean;
    unauthenticated?: boolean;
  }): void {
    const client =
      (options.fromNodeId ? this.getNode(options.fromNodeId) : undefined) ??
      this.nodes.find((n) => n.kind === 'client' && n.enabled) ??
      this.nodes.find((n) => n.kind === 'client');

    if (!client) {
      this.log('system', 'SIM ENGINE', 'warn', 'No Client Traffic computer on the field! Drag a Client Traffic part from the Toolbox.');
      this.emit();
      return;
    }

    const outLinks = this.getOutgoingLinks(client.id);
    if (outLinks.length === 0) {
      this.recordIncident(
        'DEAD_END_ROUTE',
        'warn',
        client,
        'Client Has No Outgoing Wire',
        `${client.label} tried to send a request, but nothing is wired to its OUT port.`,
        'Drag from the green OUT dot on Client to an API Gateway, Auth, Router, or Compute node!'
      );
      this.emit();
      return;
    }

    const traceId = uid('req');
    client.activityFlashMs = 260;
    client.requestsHandled++;
    this.stats.totalRequests++;

    let sql = options.customSql;
    let cacheKey = options.cacheKey;
    let label = '';
    let kind: PacketKind = 'http_read';
    let path = '/orders';
    let method: 'GET' | 'POST' = 'GET';
    let fileSizeMb = 0;

    const unauth =
      options.unauthenticated ?? (client.client ? Math.random() < client.client.unauthRate : false);

    if (options.type === 'read') {
      const readTemplates = [
        { key: 'GET:/users', sql: 'SELECT id, handle, plan FROM users ORDER BY id DESC LIMIT 5;', path: '/users' },
        { key: 'GET:/orders', sql: 'SELECT id, user_handle, item, amount_cents FROM orders ORDER BY id DESC LIMIT 5;', path: '/orders' },
        { key: 'GET:/stats', sql: 'SELECT COUNT(*) AS total_orders, SUM(amount_cents) AS revenue FROM orders;', path: '/stats' },
      ];
      const pick = readTemplates[Math.floor(Math.random() * readTemplates.length)];
      cacheKey = cacheKey || pick.key;
      sql = sql || pick.sql;
      path = pick.path;
      label = unauth ? `NO-JWT GET` : `GET ${path}`;
      kind = 'http_read';
      method = 'GET';
    } else if (options.type === 'write') {
      const user = SAMPLE_USERS[Math.floor(Math.random() * SAMPLE_USERS.length)];
      const product = SAMPLE_ITEMS[Math.floor(Math.random() * SAMPLE_ITEMS.length)];
      sql =
        sql ||
        `INSERT INTO orders (user_handle, item, amount_cents, status) VALUES ('${user}', '${product.item}', ${product.cents}, 'paid');`;
      path = '/orders';
      label = unauth ? 'NO-JWT POST' : `POST ${path}`;
      kind = 'http_write';
      method = 'POST';
    } else if (options.type === 'blob') {
      fileSizeMb = Number((Math.random() * 6 + 1.5).toFixed(1));
      path = '/upload/video.mp4';
      label = `UPLOAD ${fileSizeMb}MB`;
      kind = 'http_blob';
      method = 'POST';
    } else {
      const topic = SAMPLE_TOPICS[Math.floor(Math.random() * SAMPLE_TOPICS.length)];
      const user = SAMPLE_USERS[Math.floor(Math.random() * SAMPLE_USERS.length)];
      sql =
        sql ||
        `INSERT INTO events (topic, source, payload) VALUES ('${topic}', 'async-queue', '{"user":"${user}","ok":true}');`;
      path = `/jobs/${topic}`;
      label = options.poison ? 'POISON JOB' : `JOB ${topic}`;
      kind = 'http_async';
      method = 'POST';
    }

    const chosenLink = this.pickBestOutgoingLink(client, outLinks, kind);

    const dispatch = (extra?: string) => {
      this.spawnPacket({
        kind,
        label: extra ? `${label} (API)` : label,
        fromId: client.id,
        toId: chosenLink.to,
        durationMs: 480,
        traceId,
        hops: 1,
        visitedIds: [client.id],
        payload: {
          method,
          path,
          cacheKey,
          sql,
          table: options.type === 'async' ? 'events' : 'orders',
          originClientId: client.id,
          startedAt: this.simTimeMs,
          bypassCache: options.bypassCache,
          preferReplica: options.preferReplica ?? true,
          viaExpress: this.useExpressBridge && this.expressOnline,
          poison: options.poison,
          hasValidJwt: !unauth,
          authVerified: false,
          passedCompute: false,
          fileSizeMb,
        },
      });
      this.emit();
    };

    if (this.useExpressBridge && this.expressOnline) {
      fetch('/api/echo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ traceId, method, path }),
      })
        .then((r) => r.json())
        .then((data) => {
          this.log(client.id, 'EXPRESS BRIDGE', 'info', `Real Express HTTP 200 (${data.serverLatencyMs ?? 1}ms) -> ${method} ${path}`);
          dispatch('express');
        })
        .catch(() => dispatch());
    } else {
      dispatch();
    }
  }

  sendBurst(count = 8, mode: 'mixed' | 'writes' | 'reads' | 'async' = 'mixed'): void {
    for (let i = 0; i < count; i++) {
      window.setTimeout(() => {
        const type =
          mode === 'mixed'
            ? i % 4 === 0
              ? 'write'
              : i % 5 === 0
              ? 'async'
              : 'read'
            : mode === 'writes'
            ? 'write'
            : mode === 'reads'
            ? 'read'
            : 'async';
        this.sendRequest({ type });
      }, i * 105);
    }
  }

  loadScenario(scenarioId: string): void {
    this.mode = 'v1_scenarios';
    this.activeScenario = scenarioId;
    this.packets = [];
    this.incidents = [];
    this.pendingBootPackets.clear();
    this.serverActiveTimers.clear();

    const v1 = createV1NodesAndLinks();
    this.nodes = v1.nodes;
    this.links = v1.links;

    const gw = this.getNode('gateway-1');
    const cache = this.getNode('cache-1');
    const rep = this.getNode('sqlite-replica');
    const q = this.getNode('queue-1');

    if (scenarioId === 'cold_start_storm') {
      if (cache?.cache) cache.cache.enabled = false;
      this.log('system', 'SCENARIO', 'warn', 'Cold Start Storm: All serverless workers SLEEPING, cache bypassed. Firing burst!');
      this.sendBurst(6, 'mixed');
    } else if (scenarioId === 'sqlite_wal_sync') {
      if (rep?.sqliteReplica) rep.sqliteReplica.partitioned = true;
      this.log('system', 'SCENARIO', 'sql', 'SQLite WAL & Partition: Edge Replica PARTITIONED! Sending 4 real SQL writes...');
      this.sendBurst(4, 'writes');
      window.setTimeout(() => {
        this.sendRequest({ type: 'read', preferReplica: true, bypassCache: true });
      }, 1500);
    } else if (scenarioId === 'rate_limit_cache') {
      if (gw?.gateway) {
        gw.gateway.maxTokens = 5;
        gw.gateway.tokens = 5;
        gw.gateway.refillPerSec = 1.5;
      }
      if (cache?.cache) {
        cache.cache.enabled = true;
        cache.cache.defaultTtlMs = 15000;
      }
      this.log('system', 'SCENARIO', 'warn', 'Rate Limit & Cache Shield: Bucket tightened to 5 tokens. Firing 10 rapid reads!');
      this.sendBurst(10, 'reads');
    } else if (scenarioId === 'queue_dlq_spike') {
      if (q?.queue) q.queue.processingRateMs = 800;
      this.log('system', 'SCENARIO', 'warn', 'Async Queue & Poison Pill: Enqueuing 3 normal jobs + 1 poison pill!');
      this.sendRequest({ type: 'async' });
      window.setTimeout(() => this.sendRequest({ type: 'async', poison: true }), 180);
      window.setTimeout(() => this.sendRequest({ type: 'async' }), 360);
      window.setTimeout(() => this.sendRequest({ type: 'async' }), 540);
    } else {
      this.log('system', 'SCENARIO', 'info', 'Open Sandbox ready. Drag new parts, cut/add wires, or fire requests!');
    }

    this.emit();
  }

  resetSimulation(): void {
    sqliteEngine.resetDatabases();
    this.packets = [];
    this.events = [];
    this.incidents = [];
    this.pendingBootPackets.clear();
    this.serverActiveTimers.clear();
    this.simTimeMs = 0;
    this.autoTrafficRps = 0;
    this.nextWalFrameId = 1;
    this.stats = {
      totalRequests: 0,
      okResponses: 0,
      rateLimited: 0,
      authDenied: 0,
      errors: 0,
      crashes: 0,
      cacheHits: 0,
      cacheMisses: 0,
      coldStarts: 0,
      warmInvocations: 0,
      sqlReads: 0,
      sqlWrites: 0,
      walFramesSynced: 0,
    };

    if (this.mode === 'v2_builder') {
      this.nodes = [createNodeTemplate('client', 1, 130, 330, 'client-1')];
      this.links = [];
      this.activeScenario = 'blank_builder';
      this.log('system', 'V2 BUILDER', 'info', 'Reset Blank Canvas & both WASM SQLite databases.');
    } else {
      const v1 = createV1NodesAndLinks();
      this.nodes = v1.nodes;
      this.links = v1.links;
      this.activeScenario = 'sandbox';
      this.log('system', 'SIM ENGINE', 'info', 'Reset v1 Classic Lab & both WASM SQLite databases.');
    }
    this.emit();
  }

  /* ==================== MAIN TICK LOOP ==================== */

  tick(realDeltaMs: number): void {
    if (!this.running) return;
    const dt = Math.min(realDeltaMs, 80) * this.speed;
    this.simTimeMs += dt;

    // 1. Auto traffic generator
    if (this.autoTrafficRps > 0) {
      this.autoTrafficAccMs += dt;
      const interval = 1000 / this.autoTrafficRps;
      if (this.autoTrafficAccMs >= interval) {
        this.autoTrafficAccMs -= interval;
        const client = this.nodes.find((n) => n.kind === 'client' && n.enabled);
        const blobRoll = client?.client?.blobRate ?? 0;
        const roll = Math.random();
        if (roll < blobRoll) {
          this.sendRequest({ type: 'blob' });
        } else if (roll < this.readWriteRatio) {
          this.sendRequest({ type: 'read' });
        } else if (roll < this.readWriteRatio + (1 - this.readWriteRatio) * 0.75) {
          this.sendRequest({ type: 'write' });
        } else {
          this.sendRequest({ type: 'async' });
        }
      }
    }

    // 2. Per-node timers
    for (const node of this.nodes) {
      if (node.activityFlashMs > 0) node.activityFlashMs = Math.max(0, node.activityFlashMs - dt);
      if (node.errorFlashMs > 0) {
        node.errorFlashMs = Math.max(0, node.errorFlashMs - dt);
        if (node.errorFlashMs === 0) node.crashText = undefined;
      }

      if (node.cron && node.enabled) {
        node.cron.timerMs += dt;
        if (node.cron.timerMs >= node.cron.intervalMs) {
          node.cron.timerMs = 0;
          this.fireFromCron(node);
        }
      }

      if (node.gateway) {
        const refill = (node.gateway.refillPerSec * dt) / 1000;
        node.gateway.tokens = Math.min(node.gateway.maxTokens, node.gateway.tokens + refill);
      }

      if (node.cache) {
        const before = node.cache.entries.length;
        node.cache.entries = node.cache.entries.filter((e) => e.expiresAt > this.simTimeMs);
        if (before !== node.cache.entries.length) {
          this.log(node.id, node.label, 'info', `Evicted ${before - node.cache.entries.length} expired TTL key(s)`);
        }
      }

      if (node.breaker && node.breaker.state === 'open') {
        node.breaker.cooldownRemainingMs -= dt;
        if (node.breaker.cooldownRemainingMs <= 0) {
          node.breaker.cooldownRemainingMs = 0;
          node.breaker.state = 'half_open';
          this.log(node.id, node.label, 'warn', 'Circuit Breaker cooldown done -> HALF-OPEN (testing 1 probe request)');
        }
      }

      if (node.serverless) {
        const fn = node.serverless;
        if (fn.state === 'cold_start') {
          fn.bootRemainingMs -= dt;
          if (fn.bootRemainingMs <= 0) {
            fn.bootRemainingMs = 0;
            fn.state = 'warm';
            fn.idleRemainingMs = fn.idleTimeoutMs;
            this.log(node.id, node.label, 'success', `Cold start complete (${fn.coldStartMs}ms)! Worker is WARM.`);
            const queued = this.pendingBootPackets.get(node.id) ?? [];
            this.pendingBootPackets.delete(node.id);
            for (const pkt of queued) this.executeOnServerless(node, pkt);
          }
        } else if (fn.state === 'busy') {
          fn.execRemainingMs -= dt;
          if (fn.execRemainingMs <= 0) {
            fn.execRemainingMs = 0;
            fn.activeRequests = Math.max(0, fn.activeRequests - 1);
            fn.state = fn.activeRequests > 0 ? 'busy' : 'warm';
            fn.idleRemainingMs = fn.idleTimeoutMs;
          }
        } else if (fn.state === 'warm') {
          fn.idleRemainingMs -= dt;
          if (fn.idleRemainingMs <= 0) {
            fn.idleRemainingMs = 0;
            fn.state = 'sleeping';
            this.log(node.id, node.label, 'info', 'Idle timeout reached — scaled to 0 (SLEEPING · $0/mo)');
          }
        }
      }

      if (node.server) {
        const srv = node.server;
        if (srv.crashedMs > 0) {
          srv.crashedMs = Math.max(0, srv.crashedMs - dt);
          srv.cpuPct = 0;
          if (srv.crashedMs === 0) {
            srv.activeRequests = 0;
            this.serverActiveTimers.set(node.id, []);
            this.log(node.id, node.label, 'success', `${node.label} finished rebooting after OOM crash!`);
          }
        } else {
          const timers = (this.serverActiveTimers.get(node.id) ?? [])
            .map((t) => t - dt)
            .filter((t) => t > 0);
          this.serverActiveTimers.set(node.id, timers);
          srv.activeRequests = timers.length;
          srv.cpuPct = Math.min(100, Math.round(8 + (srv.activeRequests / srv.maxConcurrency) * 92));
        }
      }

      if (node.queue && node.enabled) {
        const q = node.queue;
        if (q.pending.length > 0) {
          q.processTimerMs += dt;
          if (q.processTimerMs >= q.processingRateMs) {
            q.processTimerMs = 0;
            const consumers = this.getOutgoingLinks(node.id).filter(
              (l) => this.getNode(l.to)?.kind !== 'dlq'
            );
            if (consumers.length > 0) {
              const msg = q.pending.shift()!;
              this.processQueueMessage(node, msg, consumers);
            }
          }
        } else {
          q.processTimerMs = 0;
        }
      }

      if (node.sqlitePrimary && node.sqlitePrimary.writeLockMs > 0) {
        node.sqlitePrimary.writeLockMs = Math.max(0, node.sqlitePrimary.writeLockMs - dt);
        if (node.sqlitePrimary.writeLockMs === 0) node.sqlitePrimary.writeLockHolder = null;
      }
    }

    // 3. Advance packets
    const arrived: SimPacket[] = [];
    const stillFlying: SimPacket[] = [];
    for (const pkt of this.packets) {
      pkt.progress += dt / pkt.durationMs;
      if (pkt.progress >= 1) arrived.push(pkt);
      else stillFlying.push(pkt);
    }
    this.packets = stillFlying;

    for (const pkt of arrived) this.handlePacketArrival(pkt);
    this.emit();
  }

  /* ==================== PACKET ROUTING & CRASH PHYSICS ==================== */

  private fireFromCron(cron: SpriteNode): void {
    if (!cron.cron) return;
    const out = this.getOutgoingLinks(cron.id);
    if (out.length === 0) return;

    cron.cron.runsCount++;
    cron.requestsHandled++;
    cron.usageUnits++;
    cron.activityFlashMs = 300;
    this.stats.totalRequests++;

    const jobType = cron.cron.jobKind;
    const kind: PacketKind = jobType === 'read' ? 'http_read' : jobType === 'write' ? 'http_write' : 'http_async';
    const sql =
      jobType === 'read'
        ? 'SELECT COUNT(*) FROM events;'
        : `INSERT INTO events (topic, source, payload) VALUES ('cron.tick', '${cron.label}', '{"run":${cron.cron.runsCount}}');`;

    const chosen = this.pickBestOutgoingLink(cron, out, kind);
    this.spawnPacket({
      kind,
      label: `CRON #${cron.cron.runsCount}`,
      fromId: cron.id,
      toId: chosen.to,
      durationMs: 460,
      traceId: uid('cron'),
      hops: 1,
      visitedIds: [cron.id],
      payload: {
        method: jobType === 'read' ? 'GET' : 'POST',
        path: '/jobs/cron',
        sql,
        table: 'events',
        startedAt: this.simTimeMs,
        hasValidJwt: true,
        authVerified: true,
        passedCompute: false,
      },
    });
  }

  private handlePacketArrival(pkt: SimPacket): void {
    const dest = this.getNode(pkt.toId);
    if (!dest) return;

    // Loop Detection (508)
    const isReturnPacket =
      pkt.kind === 'response_ok' ||
      pkt.kind === 'response_err' ||
      pkt.kind === 'cache_hit' ||
      pkt.kind === 'rate_limited' ||
      pkt.kind === 'auth_denied';

    if (!isReturnPacket) {
      const visits = pkt.visitedIds.filter((id) => id === dest.id).length;
      if (pkt.hops > 9 || visits >= 2) {
        dest.errorsCount++;
        dest.errorFlashMs = 700;
        dest.crashText = '508 LOOP!';
        this.recordIncident(
          'LOOP_DETECTED',
          'crash',
          dest,
          '508 Infinite Routing Loop',
          `Packet bounced in a cycle back into ${dest.label} (${pkt.hops} hops). Circular wires create runaway traffic storms!`,
          'Cut the backward wire causing the cycle so traffic flows forward from Ingress → Compute → Data.'
        );
        this.replyToClient(dest.id, pkt, 508, '508 LOOP', 'response_err');
        return;
      }
      pkt.hops++;
      pkt.visitedIds = [...pkt.visitedIds, dest.id];
    }

    dest.activityFlashMs = 260;

    switch (dest.kind) {
      case 'gateway':
        this.onGatewayReceive(dest, pkt);
        break;
      case 'auth':
        this.onAuthReceive(dest, pkt);
        break;
      case 'cache':
        this.onCacheReceive(dest, pkt);
        break;
      case 'router':
        this.onRouterReceive(dest, pkt);
        break;
      case 'loadbalancer':
        this.onLoadBalancerReceive(dest, pkt);
        break;
      case 'breaker':
        this.onBreakerReceive(dest, pkt);
        break;
      case 'serverless':
        this.onServerlessReceive(dest, pkt);
        break;
      case 'server':
        this.onServerReceive(dest, pkt);
        break;
      case 'queue':
        this.onQueueReceive(dest, pkt);
        break;
      case 'dlq':
        this.onDlqReceive(dest, pkt);
        break;
      case 'sqlite_primary':
        this.onSqlitePrimaryReceive(dest, pkt);
        break;
      case 'sqlite_replica':
        this.onSqliteReplicaReceive(dest, pkt);
        break;
      case 'blob':
        this.onBlobReceive(dest, pkt);
        break;
      case 'client':
        this.onClientReceive(dest, pkt);
        break;
      case 'cron':
        break;
    }
  }

  private onGatewayReceive(gw: SpriteNode, pkt: SimPacket): void {
    if (!gw.gateway || !gw.enabled) {
      this.replyToClient(gw.id, pkt, 503, '503 GW OFF', 'response_err');
      return;
    }
    if (gw.gateway.tokens < 1) {
      gw.gateway.blockedCount++;
      gw.errorsCount++;
      gw.errorFlashMs = 420;
      this.stats.rateLimited++;
      this.log(gw.id, gw.label, 'error', `429 Too Many Requests — token bucket empty for ${pkt.label}`);
      this.replyToClient(gw.id, pkt, 429, '429 LIMIT', 'rate_limited');
      return;
    }

    gw.gateway.tokens -= 1;
    gw.requestsHandled++;
    gw.usageUnits++;

    const out = this.getOutgoingLinks(gw.id);
    if (out.length === 0) {
      this.handleDeadEnd(gw, pkt);
      return;
    }

    const chosen = this.pickBestOutgoingLink(gw, out, pkt.kind, pkt.payload.bypassCache);
    const dest = this.getNode(chosen.to);
    const nextLabel = dest?.kind === 'cache' ? `CHK ${pkt.payload.path ?? ''}` : pkt.label;
    this.forwardPacket(gw.id, chosen.to, pkt, pkt.kind === 'http_async' && dest?.kind === 'queue' ? 'queue_msg' : pkt.kind, nextLabel);
  }

  private onAuthReceive(auth: SpriteNode, pkt: SimPacket): void {
    if (!auth.auth || !auth.enabled) {
      this.replyToClient(auth.id, pkt, 503, '503 AUTH OFF', 'response_err');
      return;
    }
    auth.requestsHandled++;
    auth.usageUnits++;

    if (auth.auth.requireJwt && pkt.payload.hasValidJwt === false) {
      auth.auth.rejectedCount++;
      auth.errorsCount++;
      auth.errorFlashMs = 420;
      this.stats.authDenied++;
      this.log(auth.id, auth.label, 'warn', `401 Unauthorized — blocked missing/expired JWT for ${pkt.label}`);
      this.replyToClient(auth.id, pkt, 401, '401 UNAUTH', 'auth_denied');
      return;
    }

    auth.auth.verifiedCount++;
    pkt.payload.authVerified = true;

    const out = this.getOutgoingLinks(auth.id);
    if (out.length === 0) {
      this.handleDeadEnd(auth, pkt);
      return;
    }
    const chosen = this.pickBestOutgoingLink(auth, out, pkt.kind, pkt.payload.bypassCache);
    this.forwardPacket(auth.id, chosen.to, pkt, pkt.kind, pkt.label);
  }

  private onCacheReceive(cache: SpriteNode, pkt: SimPacket): void {
    if (!cache.cache) return;
    cache.requestsHandled++;
    cache.usageUnits++;

    const out = this.getOutgoingLinks(cache.id);
    const isRead = pkt.kind === 'http_read' || pkt.kind === 'sql_read';

    if (isRead && cache.enabled && cache.cache.enabled && !pkt.payload.bypassCache) {
      const key = pkt.payload.cacheKey || 'GET:/orders';
      const hit = cache.cache.entries.find((e) => e.key === key && e.expiresAt > this.simTimeMs);
      if (hit) {
        hit.hits++;
        cache.cache.hits++;
        this.stats.cacheHits++;
        this.log(cache.id, cache.label, 'success', `CACHE HIT [${key}] — returned in ~6ms!`);
        this.replyToClient(cache.id, pkt, 200, '200 HIT', 'cache_hit');
        return;
      }
      cache.cache.misses++;
      this.stats.cacheMisses++;
      this.log(cache.id, cache.label, 'warn', `CACHE MISS [${key}] — forwarding downstream`);
    }

    if (out.length === 0) {
      this.handleDeadEnd(cache, pkt);
      return;
    }
    const chosen = this.pickBestOutgoingLink(cache, out, pkt.kind, true);
    this.forwardPacket(cache.id, chosen.to, pkt, pkt.kind, isRead ? `MISS ${pkt.payload.path ?? ''}` : pkt.label);
  }

  private onRouterReceive(router: SpriteNode, pkt: SimPacket): void {
    if (!router.router || !router.enabled) {
      this.replyToClient(router.id, pkt, 503, '503 RTR OFF', 'response_err');
      return;
    }
    router.requestsHandled++;
    router.usageUnits++;
    if (pkt.kind === 'http_read') router.router.routedReads++;
    else if (pkt.kind === 'http_write') router.router.routedWrites++;
    else router.router.routedAsync++;

    const out = this.getOutgoingLinks(router.id);
    if (out.length === 0) {
      this.handleDeadEnd(router, pkt);
      return;
    }

    if (router.router.mode === 'broadcast') {
      for (const link of out) {
        this.forwardPacket(router.id, link.to, pkt, pkt.kind, pkt.label);
      }
      return;
    }

    const chosen = this.pickBestOutgoingLink(router, out, pkt.kind, pkt.payload.bypassCache);
    this.forwardPacket(router.id, chosen.to, pkt, pkt.kind, pkt.label);
  }

  private onLoadBalancerReceive(lb: SpriteNode, pkt: SimPacket): void {
    if (!lb.loadBalancer || !lb.enabled) {
      this.replyToClient(lb.id, pkt, 503, '503 LB OFF', 'response_err');
      return;
    }

    const out = this.getOutgoingLinks(lb.id);
    if (out.length === 0) {
      this.handleDeadEnd(lb, pkt);
      return;
    }

    const healthyTargets = out
      .map((l) => this.getNode(l.to))
      .filter((n): n is SpriteNode => Boolean(n && n.enabled && !(n.server && n.server.crashedMs > 0)));

    if (healthyTargets.length === 0) {
      lb.errorsCount++;
      lb.errorFlashMs = 480;
      this.replyToClient(lb.id, pkt, 503, '503 NO HEALTHY', 'response_err');
      return;
    }

    let chosen: SpriteNode;
    if (lb.loadBalancer.strategy === 'least_busy') {
      const loadOf = (n: SpriteNode) => n.serverless?.activeRequests ?? n.server?.activeRequests ?? 0;
      chosen = [...healthyTargets].sort((a, b) => loadOf(a) - loadOf(b))[0];
    } else {
      chosen = healthyTargets[lb.loadBalancer.rrIndex % healthyTargets.length];
      lb.loadBalancer.rrIndex = (lb.loadBalancer.rrIndex + 1) % healthyTargets.length;
    }

    lb.requestsHandled++;
    lb.usageUnits++;
    lb.loadBalancer.routedCounts[chosen.id] = (lb.loadBalancer.routedCounts[chosen.id] ?? 0) + 1;
    this.forwardPacket(lb.id, chosen.id, pkt, pkt.kind, pkt.label);
  }

  private onBreakerReceive(cb: SpriteNode, pkt: SimPacket): void {
    if (!cb.breaker || !cb.enabled) {
      this.replyToClient(cb.id, pkt, 503, '503 CB OFF', 'response_err');
      return;
    }
    cb.requestsHandled++;
    cb.usageUnits++;

    if (cb.breaker.state === 'open') {
      cb.errorsCount++;
      cb.errorFlashMs = 300;
      this.recordIncident(
        'CIRCUIT_OPEN',
        'warn',
        cb,
        'Circuit Breaker OPEN (Fail-Fast)',
        `${cb.label} blocked traffic to protect an unhealthy downstream service (${Math.ceil(cb.breaker.cooldownRemainingMs / 1000)}s cooldown left).`,
        'Wait for cooldown recovery or bring the crashed/offline downstream server back online.'
      );
      this.replyToClient(cb.id, pkt, 503, '503 CB OPEN', 'response_err');
      return;
    }

    const out = this.getOutgoingLinks(cb.id);
    if (out.length === 0) {
      this.handleDeadEnd(cb, pkt);
      return;
    }

    const chosen = this.pickBestOutgoingLink(cb, out, pkt.kind);
    const dest = this.getNode(chosen.to);
    const destBroken = !dest || !dest.enabled || (dest.server && dest.server.crashedMs > 0);

    if (destBroken) {
      cb.breaker.recentFailures++;
      cb.errorsCount++;
      cb.errorFlashMs = 450;
      if (cb.breaker.recentFailures >= cb.breaker.failureThreshold) {
        cb.breaker.state = 'open';
        cb.breaker.cooldownRemainingMs = cb.breaker.cooldownMs;
        cb.breaker.trippedCount++;
        this.log(cb.id, cb.label, 'error', `Circuit Breaker TRIPPED OPEN after ${cb.breaker.recentFailures} failures!`);
      }
      this.replyToClient(cb.id, pkt, 503, '503 CB FAIL', 'response_err');
      return;
    }

    if (cb.breaker.state === 'half_open') {
      cb.breaker.state = 'closed';
      cb.breaker.recentFailures = 0;
      this.log(cb.id, cb.label, 'success', 'Circuit Breaker probe succeeded -> CLOSED (recovered)');
    }
    this.forwardPacket(cb.id, chosen.to, pkt, pkt.kind, pkt.label);
  }

  private onServerlessReceive(node: SpriteNode, pkt: SimPacket): void {
    const fn = node.serverless;
    if (!fn || !node.enabled) {
      this.replyToClient(node.id, pkt, 502, '502 FN DOWN', 'response_err');
      return;
    }

    if (fn.state === 'sleeping') {
      fn.state = 'cold_start';
      fn.bootRemainingMs = fn.coldStartMs;
      fn.coldStartCount++;
      this.stats.coldStarts++;
      const list = this.pendingBootPackets.get(node.id) ?? [];
      list.push(pkt);
      this.pendingBootPackets.set(node.id, list);
      this.log(node.id, node.label, 'warn', `COLD START triggered! Booting isolate (${fn.coldStartMs}ms)...`);
      return;
    }

    if (fn.state === 'cold_start') {
      const list = this.pendingBootPackets.get(node.id) ?? [];
      list.push(pkt);
      this.pendingBootPackets.set(node.id, list);
      return;
    }

    fn.warmHitCount++;
    this.stats.warmInvocations++;
    this.executeOnServerless(node, pkt);
  }

  private executeOnServerless(node: SpriteNode, pkt: SimPacket): void {
    const fn = node.serverless!;
    fn.state = 'busy';
    fn.activeRequests++;
    fn.execRemainingMs = 240;
    fn.idleRemainingMs = fn.idleTimeoutMs;
    node.requestsHandled++;
    node.usageUnits++;
    pkt.payload.passedCompute = true;

    const out = this.getOutgoingLinks(node.id);
    if (out.length === 0) {
      // Stateless compute with no DB wired -> returns synthetic 200 OK
      this.replyToClient(node.id, pkt, 200, '200 FN OK', 'response_ok');
      return;
    }

    this.routeFromCompute(node, out, pkt);
  }

  private onServerReceive(node: SpriteNode, pkt: SimPacket): void {
    const srv = node.server;
    if (!srv || !node.enabled) {
      this.replyToClient(node.id, pkt, 502, '502 SRV OFF', 'response_err');
      return;
    }

    if (srv.crashedMs > 0) {
      node.errorsCount++;
      node.errorFlashMs = 400;
      this.replyToClient(node.id, pkt, 503, '503 OOM DOWN', 'response_err');
      return;
    }

    const timers = this.serverActiveTimers.get(node.id) ?? [];
    if (timers.length >= srv.maxConcurrency) {
      srv.crashedMs = 4200;
      srv.crashCount++;
      node.errorsCount++;
      node.errorFlashMs = 1200;
      node.crashText = 'OOM CRASH!';
      this.recordIncident(
        'SERVER_OOM',
        'crash',
        node,
        'Always-On Server OOM Crash (100% CPU)',
        `${node.label} hit its max concurrency (${srv.maxConcurrency}) and crashed! Rebooting for 4.2s.`,
        'Add a Load Balancer + 2nd Server, put a Rate Limiter in front, or upgrade instance size.'
      );
      this.replyToClient(node.id, pkt, 503, '503 OOM CRASH', 'response_err');
      return;
    }

    timers.push(srv.execMs);
    this.serverActiveTimers.set(node.id, timers);
    srv.activeRequests = timers.length;
    node.requestsHandled++;
    pkt.payload.passedCompute = true;

    const out = this.getOutgoingLinks(node.id);
    if (out.length === 0) {
      this.replyToClient(node.id, pkt, 200, '200 SRV OK', 'response_ok');
      return;
    }

    this.routeFromCompute(node, out, pkt);
  }

  private routeFromCompute(compute: SpriteNode, out: SimLink[], pkt: SimPacket): void {
    const chosen = this.pickBestOutgoingLink(compute, out, pkt.kind, pkt.payload.bypassCache);
    const dest = this.getNode(chosen.to);
    if (!dest) return;

    const isWrite = pkt.kind === 'http_write';
    const isBlob = pkt.kind === 'http_blob';
    let nextKind: PacketKind = pkt.kind;
    let nextLabel = pkt.label;

    if (dest.kind === 'sqlite_primary' || dest.kind === 'sqlite_replica') {
      if (isBlob) {
        nextKind = 'http_blob';
        nextLabel = 'BLOB->SQL?';
      } else {
        nextKind = isWrite ? 'sql_write' : 'sql_read';
        nextLabel = isWrite ? 'SQL INSERT' : 'SQL SELECT';
      }
    }

    this.forwardPacket(compute.id, dest.id, pkt, nextKind, nextLabel);
  }

  private onQueueReceive(qNode: SpriteNode, pkt: SimPacket): void {
    if (!qNode.queue || !qNode.enabled) {
      this.replyToClient(qNode.id, pkt, 503, '503 Q OFF', 'response_err');
      return;
    }

    // Real-world mismatch: routing a synchronous GET read into a Message Queue!
    if (pkt.kind === 'http_read' || pkt.kind === 'sql_read') {
      qNode.errorsCount++;
      qNode.errorFlashMs = 650;
      qNode.crashText = 'SYNC MISMATCH!';
      this.recordIncident(
        'PROTOCOL_MISMATCH',
        'crash',
        qNode,
        'Protocol Mismatch: Sync GET → Message Queue',
        `A synchronous GET read (${pkt.label}) was routed into ${qNode.label}. Queues buffer fire-and-forget async jobs—they cannot return live SELECT query rows!`,
        'Use a Method / Path Router to send GET reads to Cache or Compute, and only route Async Jobs to the Queue.'
      );
      this.replyToClient(qNode.id, pkt, 504, '504 NO SYNC', 'response_err');
      return;
    }

    if (qNode.queue.pending.length >= qNode.queue.maxCapacity) {
      qNode.queue.droppedCount++;
      qNode.errorsCount++;
      qNode.errorFlashMs = 700;
      qNode.crashText = 'OVERFLOW!';
      const hasConsumer = this.getOutgoingLinks(qNode.id).some((l) => this.getNode(l.to)?.kind !== 'dlq');
      this.recordIncident(
        'QUEUE_OVERFLOW',
        'crash',
        qNode,
        'Message Queue Overflow (Buffer 100% Full)',
        hasConsumer
          ? `${qNode.label} exceeded max capacity (${qNode.queue.maxCapacity}) because jobs arrived faster than the consumer drains them.`
          : `${qNode.label} filled to ${qNode.queue.maxCapacity}/${qNode.queue.maxCapacity} because NO downstream Worker or SQLite Primary is wired to drain it!`,
        hasConsumer
          ? 'Speed up the queue drain interval or increase queue capacity.'
          : 'Wire this Queue OUT port to a Serverless Worker or SQLite Primary!'
      );
      this.replyToClient(qNode.id, pkt, 503, '503 Q FULL', 'response_err');
      return;
    }

    qNode.requestsHandled++;
    qNode.usageUnits++;
    const poison = Boolean(pkt.payload.poison || qNode.queue.failNextAsPoison);
    if (qNode.queue.failNextAsPoison) qNode.queue.failNextAsPoison = false;

    const msg: QueueMessage = {
      id: uid('msg'),
      topic: pkt.payload.path?.replace('/jobs/', '') || 'event.job',
      payload: poison ? '{"corrupt":true,"schema":"INVALID"}' : `{"trace":"${pkt.traceId}"}`,
      sql:
        pkt.payload.sql ||
        `INSERT INTO events (topic, source, payload) VALUES ('job.done', 'async-queue', '{"trace":"${pkt.traceId}"}');`,
      attempts: 0,
      maxAttempts: 3,
      poison,
      enqueuedAt: this.simTimeMs,
    };

    qNode.queue.pending.push(msg);
    this.log(qNode.id, qNode.label, 'info', `Enqueued ${msg.topic} (${qNode.queue.pending.length}/${qNode.queue.maxCapacity})`);
    this.replyToClient(qNode.id, pkt, 202, '202 QUEUED', 'response_ok');
  }

  private processQueueMessage(qNode: SpriteNode, msg: QueueMessage, consumerLinks: SimLink[]): void {
    const q = qNode.queue!;
    msg.attempts++;
    qNode.activityFlashMs = 300;

    if (msg.poison) {
      qNode.errorFlashMs = 450;
      qNode.errorsCount++;
      if (msg.attempts < msg.maxAttempts) {
        msg.errorReason = `Schema validation failed (attempt ${msg.attempts}/${msg.maxAttempts})`;
        q.pending.push(msg);
        this.log(qNode.id, qNode.label, 'warn', `Retry ${msg.attempts}/${msg.maxAttempts} for ${msg.id}`);
      } else {
        msg.errorReason = 'Poison pill exceeded max retries -> quarantined in DLQ';
        this.stats.errors++;
        const dlqLink = this.getOutgoingLinks(qNode.id).find((l) => this.getNode(l.to)?.kind === 'dlq');
        if (dlqLink) {
          this.spawnPacket({
            kind: 'queue_dlq',
            label: `DLQ ${msg.id.slice(-4)}`,
            fromId: qNode.id,
            toId: dlqLink.to,
            durationMs: 480,
            traceId: uid('dlq'),
            hops: 1,
            visitedIds: [qNode.id],
            payload: { queueMsg: msg, startedAt: this.simTimeMs },
          });
          this.log(qNode.id, qNode.label, 'error', `Routed poison pill ${msg.id} to wired Dead-Letter Queue!`);
        } else {
          q.dlq.unshift(msg);
          this.log(qNode.id, qNode.label, 'error', `Moved ${msg.id} to internal DLQ (tip: wire a standalone DLQ piece too!)`);
        }
      }
      return;
    }

    q.processedCount++;
    const chosen = consumerLinks[q.processedCount % consumerLinks.length];
    const dest = this.getNode(chosen.to);
    this.spawnPacket({
      kind: dest?.kind === 'sqlite_primary' ? 'sql_write' : 'http_write',
      label: `FLUSH ${msg.topic.slice(0, 7)}`,
      fromId: qNode.id,
      toId: chosen.to,
      durationMs: 520,
      traceId: uid('qflush'),
      hops: 1,
      visitedIds: [qNode.id],
      payload: {
        sql: msg.sql,
        table: 'events',
        startedAt: this.simTimeMs,
        queueMsg: msg,
        hasValidJwt: true,
        authVerified: true,
        passedCompute: true,
      },
    });
  }

  private onDlqReceive(dlqNode: SpriteNode, pkt: SimPacket): void {
    if (!dlqNode.dlq) return;
    if (pkt.kind !== 'queue_dlq' && !pkt.payload.queueMsg) {
      dlqNode.errorsCount++;
      dlqNode.errorFlashMs = 600;
      dlqNode.crashText = 'DLQ MISWIRE!';
      this.recordIncident(
        'PROTOCOL_MISMATCH',
        'warn',
        dlqNode,
        'Live Traffic Wired Directly Into DLQ',
        `${dlqNode.label} received regular ${pkt.label} traffic. Dead-Letter Queues should only receive failed retries from a Message Queue!`,
        'Wire a Message Queue OUT port → DLQ IN port instead of routing live HTTP traffic directly into DLQ.'
      );
      this.replyToClient(dlqNode.id, pkt, 400, '400 DLQ ONLY', 'response_err');
      return;
    }

    dlqNode.requestsHandled++;
    dlqNode.usageUnits++;
    if (pkt.payload.queueMsg) {
      dlqNode.dlq.messages.unshift(pkt.payload.queueMsg);
    }
    this.log(dlqNode.id, dlqNode.label, 'error', `Quarantined poison pill (${dlqNode.dlq.messages.length} in DLQ)`);
  }

  private onSqlitePrimaryReceive(pri: SpriteNode, pkt: SimPacket): void {
    const db = pri.sqlitePrimary;
    if (!db || !pri.enabled) {
      this.replyToClient(pri.id, pkt, 503, '503 DB OFF', 'response_err');
      return;
    }

    // Check realistic architecture problems!
    if (pkt.kind === 'http_blob') {
      pri.errorsCount++;
      pri.errorFlashMs = 600;
      pri.crashText = 'BLOB IN SQL!';
      this.recordIncident(
        'PROTOCOL_MISMATCH',
        'warn',
        pri,
        'Heavy File Upload Sent to SQLite',
        `A ${pkt.payload.fileSizeMb ?? 3}MB media upload was routed into ${pri.label}. Storing large binary files inside SQLite bloats WAL logs and slows queries!`,
        'Add a Method Router + Object / Blob Storage piece and wire uploads to Blob Storage.'
      );
      this.replyToClient(pri.id, pkt, 413, '413 TOO BIG', 'response_err');
      return;
    }

    const fromNode = this.getNode(pkt.fromId);
    if (fromNode?.kind === 'client' && !pkt.payload.passedCompute) {
      pri.errorFlashMs = 700;
      pri.crashText = 'RAW DB EXPOSED!';
      this.recordIncident(
        'DIRECT_DB_EXPOSURE',
        'crash',
        pri,
        'Security Breach: Client Wired Directly to SQLite!',
        `${fromNode.label} sent traffic straight into ${pri.label} with no API Gateway, Auth, or Compute layer! In production this exposes raw SQL to the public internet.`,
        'Place an API Gateway, Auth Verifier, and Serverless Worker (or Server) between Client and SQLite.'
      );
    }

    const isWrite = pkt.kind === 'sql_write' || pkt.kind === 'http_write' || pkt.kind === 'http_async';
    if (isWrite && pkt.payload.hasValidJwt === false && !pkt.payload.authVerified) {
      pri.errorFlashMs = 650;
      pri.crashText = 'UNAUTH WRITE!';
      this.recordIncident(
        'UNAUTHORIZED_ACCESS',
        'crash',
        pri,
        'Security Breach: Unauthenticated Database Write!',
        `A request with NO valid JWT wrote directly into ${pri.label} because no Auth / JWT Verifier blocked it!`,
        'Insert an Auth / JWT Verifier piece upstream so unauthenticated writes are rejected with HTTP 401.'
      );
    }

    pri.requestsHandled++;
    pri.usageUnits++;
    const sql = pkt.payload.sql || 'SELECT COUNT(*) FROM orders;';

    if (isWrite) {
      if (db.writeLockMs > 0) {
        db.contentionCount++;
        pri.errorFlashMs = 300;
        this.recordIncident(
          'SQLITE_BUSY',
          'warn',
          pri,
          'SQLITE_BUSY Write Lock Contention',
          `Concurrent writes collided on ${pri.label} (${db.journalMode} mode). SQLite allows 1 writer at a time.`,
          'Switch to WAL mode, add a Message Queue to smooth write bursts, or add a Rate Limiter.'
        );
      }
      db.writeLockMs = db.journalMode === 'WAL' ? 280 : 620;
      db.writeLockHolder = pkt.traceId;
      db.totalWrites++;
      db.lastSql = sql;
      this.stats.sqlWrites++;

      const res = sqliteEngine.execute('primary', sql);
      if (res.error) {
        pri.errorsCount++;
        pri.errorFlashMs = 450;
        this.log(pri.id, pri.label, 'error', `SQLite Primary write failed: ${res.error}`);
      } else {
        this.log(pri.id, pri.label, 'sql', `Primary WRITE (${res.durationMs}ms, ${db.journalMode}): ${sql.slice(0, 70)}`);
        this.recordPrimaryWalFrame(pri, sql, pkt.payload.table || 'orders');

        // Invalidate caches that have write invalidation enabled
        for (const cache of this.nodes.filter((n) => n.cache?.invalidateOnWrite)) {
          if (cache.cache!.entries.length > 0) {
            cache.cache!.entries = [];
            cache.activityFlashMs = 240;
          }
        }
      }

      if (pkt.payload.originClientId) {
        this.replyToClient(pri.id, pkt, res.error ? 500 : 201, res.error ? '500 SQL ERR' : '201 WRITTEN', res.error ? 'response_err' : 'response_ok');
      }
    } else {
      db.totalReads++;
      db.lastSql = sql;
      this.stats.sqlReads++;
      const res = sqliteEngine.execute('primary', sql);
      this.populateCachesFromRead(pkt, `${res.rowCount} row(s) from Primary`);
      this.log(pri.id, pri.label, 'sql', `Primary READ (${res.durationMs}ms, ${res.rowCount} rows)`);
      this.replyToClient(pri.id, pkt, 200, `200 (${res.rowCount}r)`, 'response_ok');
    }
  }

  private recordPrimaryWalFrame(pri: SpriteNode, sql: string, table: string): void {
    if (!pri.sqlitePrimary) return;

    const frame: WalFrame = {
      frameId: this.nextWalFrameId++,
      sql,
      table,
      createdAt: this.simTimeMs,
      checkpointed: pri.sqlitePrimary.journalMode === 'DELETE',
      replicated: false,
    };

    pri.sqlitePrimary.walFrames.unshift(frame);
    if (pri.sqlitePrimary.walFrames.length > 24) pri.sqlitePrimary.walFrames.pop();

    const uncheckpointed = pri.sqlitePrimary.walFrames.filter((f) => !f.checkpointed).length;
    if (pri.sqlitePrimary.journalMode === 'WAL' && uncheckpointed >= pri.sqlitePrimary.checkpointThreshold) {
      for (const f of pri.sqlitePrimary.walFrames) f.checkpointed = true;
      pri.sqlitePrimary.checkpointsDone++;
      this.log(pri.id, pri.label, 'info', `Auto-checkpoint reached (${pri.sqlitePrimary.checkpointThreshold} WAL frames merged)`);
    }

    // Stream WAL frames ONLY to Edge Replicas wired from this Primary!
    const walLinks = this.getOutgoingLinks(pri.id).filter((l) => this.getNode(l.to)?.kind === 'sqlite_replica');
    for (const link of walLinks) {
      const rep = this.getNode(link.to);
      if (!rep?.sqliteReplica || !rep.enabled) continue;
      if (rep.sqliteReplica.partitioned) {
        rep.sqliteReplica.pendingFrames.push(frame);
        this.log(rep.id, rep.label, 'warn', `WAL #${frame.frameId} buffered (${rep.sqliteReplica.pendingFrames.length} behind — partitioned)`);
      } else {
        this.spawnPacket({
          kind: 'wal_sync',
          label: `WAL #${frame.frameId}`,
          fromId: pri.id,
          toId: rep.id,
          durationMs: Math.max(420, rep.sqliteReplica.replicationLagMs),
          traceId: uid('wal'),
          hops: 1,
          visitedIds: [pri.id],
          payload: { walFrame: frame, startedAt: this.simTimeMs },
        });
      }
    }
  }

  private onSqliteReplicaReceive(rep: SpriteNode, pkt: SimPacket): void {
    const state = rep.sqliteReplica;
    if (!state || !rep.enabled) {
      this.replyToClient(rep.id, pkt, 503, '503 REP OFF', 'response_err');
      return;
    }

    if (pkt.kind === 'wal_sync' && pkt.payload.walFrame) {
      const frame = pkt.payload.walFrame;
      const res = sqliteEngine.execute('replica', frame.sql);
      state.syncedFrameId = Math.max(state.syncedFrameId, frame.frameId);
      state.lastSyncAt = this.simTimeMs;
      this.stats.walFramesSynced++;

      const pri = this.getNode(pkt.fromId);
      const match = pri?.sqlitePrimary?.walFrames.find((f) => f.frameId === frame.frameId);
      if (match) match.replicated = true;

      this.log(rep.id, rep.label, res.error ? 'error' : 'success', `Applied WAL #${frame.frameId} to Edge Replica SQLite`);
      return;
    }

    // REAL CRASH: Attempting to WRITE to a Read-Only Edge Replica!
    if (pkt.kind === 'sql_write' || pkt.kind === 'http_write' || pkt.kind === 'http_async') {
      rep.errorsCount++;
      state.readonlyCrashes++;
      rep.errorFlashMs = 950;
      rep.crashText = 'READONLY CRASH!';
      this.recordIncident(
        'SQLITE_READONLY',
        'crash',
        rep,
        'SQLITE_READONLY Crash: Write Sent to Read Replica!',
        `A write mutation (${pkt.label}) landed on ${rep.label}, which is a read-only edge copy!`,
        'Wire POST writes to SQLite Primary instead, and add a Primary → Replica WAL Sync wire so updates replicate automatically.'
      );
      this.replyToClient(rep.id, pkt, 500, '500 READONLY', 'response_err');
      return;
    }

    // Warning if Replica has no WAL Sync wire from any Primary
    const hasWalSource = this.links.some((l) => l.to === rep.id && this.getNode(l.from)?.kind === 'sqlite_primary');
    if (!hasWalSource) {
      this.recordIncident(
        'UNSYNCED_REPLICA',
        'warn',
        rep,
        'Orphaned Read Replica (No WAL Sync Wire)',
        `${rep.label} served a read, but no SQLite Primary is wired to sync WAL frames into it—data will stay permanently stale!`,
        'Drag a wire from SQLite Primary OUT → SQLite Replica IN to establish a WAL Replication Stream.'
      );
    }

    rep.requestsHandled++;
    rep.usageUnits++;
    state.totalReads++;
    this.stats.sqlReads++;
    const sql = pkt.payload.sql || 'SELECT * FROM orders ORDER BY id DESC LIMIT 5;';
    const res = sqliteEngine.execute('replica', sql);
    const isStale = (state.partitioned && state.pendingFrames.length > 0) || !hasWalSource;
    if (isStale) state.staleReads++;

    this.populateCachesFromRead(pkt, `${res.rowCount} row(s) from Edge Replica`);
    this.log(rep.id, rep.label, isStale ? 'warn' : 'sql', `Replica READ (${res.durationMs}ms, ${res.rowCount} rows)${isStale ? ' [STALE]' : ''}`);
    this.replyToClient(rep.id, pkt, 200, isStale ? '200 STALE' : `200 (${res.rowCount}r)`, 'response_ok');
  }

  private onBlobReceive(blob: SpriteNode, pkt: SimPacket): void {
    if (!blob.blob || !blob.enabled) {
      this.replyToClient(blob.id, pkt, 503, '503 BLOB OFF', 'response_err');
      return;
    }

    if (pkt.kind !== 'http_blob') {
      blob.errorsCount++;
      blob.errorFlashMs = 600;
      blob.crashText = 'NOT A FILE!';
      this.recordIncident(
        'PROTOCOL_MISMATCH',
        'warn',
        blob,
        'SQL/JSON Request Sent to Blob Storage',
        `${blob.label} stores media files (images, PDFs, videos), not relational SQL queries like ${pkt.label}.`,
        'Use a Method / Path Router to route media uploads to Blob Storage and SQL queries to SQLite.'
      );
      this.replyToClient(blob.id, pkt, 400, '400 NOT FILE', 'response_err');
      return;
    }

    blob.requestsHandled++;
    blob.usageUnits++;
    blob.blob.storedFiles++;
    blob.blob.totalMb = Number((blob.blob.totalMb + (pkt.payload.fileSizeMb ?? 2.5)).toFixed(1));
    this.log(blob.id, blob.label, 'success', `Stored ${pkt.payload.fileSizeMb ?? 2.5}MB file (total: ${blob.blob.totalMb}MB)`);
    this.replyToClient(blob.id, pkt, 201, '201 STORED', 'response_ok');
  }

  private onClientReceive(client: SpriteNode, pkt: SimPacket): void {
    const latency = Math.max(4, Math.round(this.simTimeMs - pkt.payload.startedAt));
    client.avgLatencyMs = client.avgLatencyMs === 0 ? latency : Math.round(client.avgLatencyMs * 0.75 + latency * 0.25);

    if (pkt.kind === 'rate_limited' || pkt.kind === 'auth_denied' || pkt.kind === 'response_err') {
      client.errorsCount++;
      client.errorFlashMs = 320;
      if (pkt.kind === 'response_err') this.stats.errors++;
    } else {
      this.stats.okResponses++;
    }
  }

  /* ==================== HELPERS ==================== */

  private handleDeadEnd(node: SpriteNode, pkt: SimPacket): void {
    node.errorsCount++;
    node.errorFlashMs = 600;
    node.crashText = 'NO WIRE OUT!';
    this.recordIncident(
      'DEAD_END_ROUTE',
      'warn',
      node,
      `Dead End at ${node.label} (No Outgoing Wire)`,
      `${pkt.label} arrived at ${node.label}, but nothing is connected to its OUT port so the packet was dropped!`,
      `Drag from ${node.label}'s green OUT dot to the next computer in your pipeline.`
    );
    this.replyToClient(node.id, pkt, 502, '502 NO ROUTE', 'response_err');
  }

  private pickBestOutgoingLink(source: SpriteNode, links: SimLink[], kind: PacketKind, bypassCache = false): SimLink {
    if (links.length === 1) return links[0];

    const byTarget = (predicate: (n: SpriteNode) => boolean) =>
      links.find((l) => {
        const n = this.getNode(l.to);
        return n && n.enabled && predicate(n);
      });

    if (kind === 'http_async' || kind === 'queue_msg') {
      const q = byTarget((n) => n.kind === 'queue');
      if (q) return q;
    }
    if (kind === 'http_blob') {
      const b = byTarget((n) => n.kind === 'blob');
      if (b) return b;
    }
    if (kind === 'http_read') {
      if (!bypassCache) {
        const c = byTarget((n) => n.kind === 'cache' && Boolean(n.cache?.enabled));
        if (c) return c;
      }
      if (source.kind === 'serverless' || source.kind === 'server') {
        const rep = byTarget((n) => n.kind === 'sqlite_replica');
        if (rep) return rep;
        const pri = byTarget((n) => n.kind === 'sqlite_primary');
        if (pri) return pri;
      }
    }
    if (kind === 'http_write' || kind === 'sql_write') {
      if (source.kind === 'serverless' || source.kind === 'server') {
        const pri = byTarget((n) => n.kind === 'sqlite_primary');
        if (pri) return pri;
      }
      // Avoid cache & queue for sync writes when LB/Router/Auth/Compute is available
      const direct = byTarget(
        (n) => n.kind !== 'cache' && n.kind !== 'queue' && n.kind !== 'dlq' && n.kind !== 'blob'
      );
      if (direct) return direct;
    }

    // Prefer auth / router / lb / compute over dead-end sinks
    const standard = byTarget((n) => n.kind !== 'dlq' && n.kind !== 'cache');
    return standard ?? links[0];
  }

  private forwardPacket(fromId: string, toId: string, pkt: SimPacket, nextKind: PacketKind, nextLabel: string): void {
    this.spawnPacket({
      kind: nextKind,
      label: nextLabel,
      fromId,
      toId,
      durationMs: 430,
      traceId: pkt.traceId,
      hops: pkt.hops,
      visitedIds: pkt.visitedIds,
      payload: pkt.payload,
    });
  }

  private populateCachesFromRead(pkt: SimPacket, preview: string): void {
    if (!pkt.payload.cacheKey || pkt.payload.bypassCache) return;
    const key = pkt.payload.cacheKey;
    for (const cache of this.nodes.filter((n) => n.enabled && n.cache?.enabled)) {
      const existing = cache.cache!.entries.find((e) => e.key === key);
      if (existing) {
        existing.expiresAt = this.simTimeMs + cache.cache!.defaultTtlMs;
        existing.valuePreview = preview;
      } else {
        cache.cache!.entries.unshift({
          key,
          valuePreview: preview,
          expiresAt: this.simTimeMs + cache.cache!.defaultTtlMs,
          ttlMs: cache.cache!.defaultTtlMs,
          hits: 0,
        });
        if (cache.cache!.entries.length > cache.cache!.maxEntries) {
          cache.cache!.entries.pop();
        }
      }
    }
  }

  private replyToClient(fromId: string, pkt: SimPacket, statusCode: number, label: string, kind: PacketKind): void {
    if (!pkt.payload.originClientId || !this.getNode(pkt.payload.originClientId)) return;
    this.spawnPacket({
      kind,
      label,
      fromId,
      toId: pkt.payload.originClientId,
      durationMs: 470,
      traceId: pkt.traceId,
      hops: pkt.hops,
      visitedIds: pkt.visitedIds,
      payload: { ...pkt.payload, statusCode, resultSummary: label },
    });
  }

  private recordIncident(
    code: IncidentCode,
    severity: 'warn' | 'crash',
    node: SpriteNode,
    title: string,
    why: string,
    howToFix: string
  ): void {
    if (severity === 'crash') this.stats.crashes++;
    const existing = this.incidents.find((i) => i.code === code && i.nodeId === node.id);
    if (existing) {
      existing.count++;
      existing.lastSeenMs = this.simTimeMs;
      existing.why = why;
    } else {
      this.incidents.unshift({
        id: uid('inc'),
        code,
        severity,
        nodeId: node.id,
        nodeLabel: node.label,
        title,
        why,
        howToFix,
        count: 1,
        lastSeenMs: this.simTimeMs,
      });
    }
    this.log(node.id, node.label, severity === 'crash' ? 'error' : 'warn', `[${code}] ${title}`);
  }

  private getOutgoingLinks(nodeId: string): SimLink[] {
    return this.links.filter((l) => l.from === nodeId);
  }

  private spawnPacket(params: Omit<SimPacket, 'id' | 'progress' | 'createdAt'>): void {
    if (this.packets.length > 75) this.packets.shift();
    this.packets.push({ ...params, id: uid('pkt'), progress: 0, createdAt: this.simTimeMs });
  }

  private getNode(id: string): SpriteNode | undefined {
    return this.nodes.find((n) => n.id === id);
  }

  private log(nodeId: string, nodeLabel: string, level: TraceEvent['level'], message: string, latencyMs?: number): void {
    this.events.unshift({
      id: uid('ev'),
      timestamp: this.simTimeMs,
      traceId: uid('t'),
      nodeId,
      nodeLabel,
      level,
      message,
      latencyMs,
    });
    if (this.events.length > 140) this.events.pop();
  }
}

export const simulationEngine = new SimulationEngine();
