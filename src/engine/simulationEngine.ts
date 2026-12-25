import type {
  AppMode,
  BlueprintData,
  ChallengeRuntimeState,
  CloudCostSummary,
  CostBreakdownItem,
  FloatingPopup,
  IncidentCode,
  IncidentRecord,
  LatencyPercentiles,
  LinkKind,
  NodeKind,
  PacketKind,
  PortName,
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
import { soundEngine } from './soundEngine';
import { saveDb } from './saveDb';
import { CHALLENGE_LEVELS } from '../data/challenges';
import { sanitizeBlueprint, MAX_BLUEPRINT_NODES } from '../utils/blueprintShare';

function escapeSqlLiteral(val: string): string {
  return val.replace(/'/g, "''");
}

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
    id: 'tutorial_simple',
    name: 'Guided Tutorial (4 Parts)',
    badge: 'TUTORIAL',
    description: 'Clean 4-computer starter backend with an interactive step-by-step checklist.',
    stepsHint: 'Follow the 4 steps: Read data, Save a row, inspect Main Database, and add Fast Memory!',
  },
  {
    id: 'sandbox',
    name: 'Full Backend Demo',
    badge: 'DEMO',
    description: 'All 9 core computers active & editable. Add parts, cut wires, or rewire freely.',
    stepsHint: 'Click any computer or wire to see what it does in plain English.',
  },
  {
    id: 'cold_start_storm',
    name: 'Waking Sleeping Workers',
    badge: 'WORKERS',
    description: 'Puts Cloud Workers to sleep and fires a burst to show wake-up delay vs Always-On PCs.',
    stepsHint: 'Compare $0-idle Cloud Workers against dragging an Always-On PC ($28/mo, 0ms start)!',
  },
  {
    id: 'sqlite_wal_sync',
    name: 'Database Copy & Outage',
    badge: 'DATABASE',
    description: 'Breaks the sync wire to Read-Only Copy, saves live rows on Main Database, then lets you heal it.',
    stepsHint: 'Compare real row counts on Main Database vs Read-Only Copy before and after healing!',
  },
  {
    id: 'rate_limit_cache',
    name: 'Traffic Spike & Fast Memory',
    badge: 'SPEED',
    description: 'Tightens Traffic Gate to 5 tokens & warms Fast Memory so repeat reads skip the database.',
    stepsHint: 'Click Fast Memory to watch countdown timers and Traffic Gate to watch 429 blocks.',
  },
  {
    id: 'queue_dlq_spike',
    name: 'Background Queue & Broken Job',
    badge: 'QUEUES',
    description: 'Pushes normal jobs + 1 broken job into Task Queue so retries land in the Failed Jobs Bin.',
    stepsHint: 'Click Task Queue (or wire a Failed Jobs Bin) and hit Fix & Replay.',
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
    x: Math.round(x),
    y: Math.round(y),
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
        label: index === 1 ? 'User Device' : `User #${index}`,
        subtitle: 'Sends traffic',
        avgLatencyMs: 0,
        client: { unauthRate: 0, blobRate: 0 },
      };
    case 'cron':
      return {
        ...base,
        label: index === 1 ? 'Auto Timer' : `Timer #${index}`,
        subtitle: 'Runs every 4s',
        cron: { intervalMs: 4000, timerMs: 0, jobKind: 'async', runsCount: 0 },
      };
    case 'gateway':
      return {
        ...base,
        label: index === 1 ? 'Traffic Gate' : `Gate #${index}`,
        subtitle: 'Rate limiter',
        avgLatencyMs: 12,
        gateway: { tokens: 14, maxTokens: 14, refillPerSec: 4, blockedCount: 0 },
      };
    case 'auth':
      return {
        ...base,
        label: index === 1 ? 'Login Check' : `Login #${index}`,
        subtitle: 'Blocks intruders',
        avgLatencyMs: 15,
        auth: { requireJwt: true, tokenTtlSec: 3600, rejectedCount: 0, verifiedCount: 0 },
      };
    case 'cache':
      return {
        ...base,
        label: index === 1 ? 'Fast Memory' : `Memory #${index}`,
        subtitle: 'Repeat reads',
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
        label: index === 1 ? 'Traffic Sorter' : `Sorter #${index}`,
        subtitle: 'Read · Save · Job',
        avgLatencyMs: 5,
        router: { mode: 'smart_method', routedReads: 0, routedWrites: 0, routedAsync: 0 },
      };
    case 'loadbalancer':
      return {
        ...base,
        label: index === 1 ? 'Traffic Splitter' : `Splitter #${index}`,
        subtitle: 'Shares load',
        avgLatencyMs: 8,
        loadBalancer: { strategy: 'round_robin', rrIndex: 0, routedCounts: {} },
      };
    case 'breaker':
      return {
        ...base,
        label: index === 1 ? 'Safety Switch' : `Switch #${index}`,
        subtitle: 'Stops crashes',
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
      const regions = ['US-East', 'Europe', 'Asia', 'South Am'];
      const reg = regions[(index - 1) % regions.length];
      return {
        ...base,
        label: `Cloud Worker #${index}`,
        subtitle: `${reg} · $0 idle`,
        avgLatencyMs: 45,
        serverless: {
          state: 'sleeping',
          coldStartMs: 900 + ((index - 1) % 3) * 150,
          bootRemainingMs: 0,
          idleTimeoutMs: 10000,
          idleRemainingMs: 0,
          execRemainingMs: 0,
          activeRequests: 0,
          maxConcurrency: 4,
          throttledCount: 0,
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
        label: `Always-On PC #${index}`,
        subtitle: '0ms start · $28/m',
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
        label: index === 1 ? 'Task Queue' : `Queue #${index}`,
        subtitle: 'Background jobs',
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
        label: index === 1 ? 'Failed Jobs Bin' : `Failed Bin #${index}`,
        subtitle: 'Broken jobs',
        avgLatencyMs: 10,
        dlq: { messages: [], replayedCount: 0 },
      };
    case 'sqlite_primary':
      return {
        ...base,
        label: index === 1 ? 'Main Database' : `Main DB #${index}`,
        subtitle: 'Live SQL · Saves',
        avgLatencyMs: 14,
        sqlitePrimary: {
          journalMode: 'WAL',
          busyTimeoutMs: 450,
          writeLockMs: 0,
          writeLockHolder: null,
          waitingLockCount: 0,
          contentionCount: 0,
          busyFailures: 0,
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
        label: index === 1 ? 'Read-Only Copy' : `Read Copy #${index}`,
        subtitle: 'Live SQL · Reads',
        avgLatencyMs: 9,
        sqliteReplica: {
          region: 'Edge Copy',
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
        label: index === 1 ? 'File Storage' : `Files #${index}`,
        subtitle: 'Photos & videos',
        avgLatencyMs: 85,
        blob: { storedFiles: 2, totalMb: 14.5, latencyMs: 120, maxMb: 500 },
      };
  }
}

function inferLinkMeta(from: SpriteNode, to: SpriteNode, fromPort?: PortName): { kind: LinkKind; label: string; dashed?: boolean } {
  if (fromPort === 'wal' || (from.kind === 'sqlite_primary' && to.kind === 'sqlite_replica')) {
    return { kind: 'wal', label: 'Sync Copy', dashed: true };
  }
  if (fromPort === 'dlq' || (from.kind === 'queue' && to.kind === 'dlq')) {
    return { kind: 'dlq', label: 'Failed Jobs', dashed: true };
  }
  if (fromPort === 'get') return { kind: 'http', label: 'Read' };
  if (fromPort === 'post') return { kind: 'sql_write', label: 'Save' };
  if (fromPort === 'job') return { kind: 'queue', label: 'Job', dashed: true };
  if (fromPort === 'blob') return { kind: 'custom', label: 'File' };
  if (fromPort === 'miss') return { kind: 'cache', label: 'Miss', dashed: true };

  if (to.kind === 'cache') return { kind: 'cache', label: 'Check Memory' };
  if (from.kind === 'cache') return { kind: 'cache', label: 'Miss', dashed: true };
  if (to.kind === 'queue') return { kind: 'queue', label: 'Queue Job', dashed: true };
  if (to.kind === 'sqlite_primary') {
    return { kind: 'sql_write', label: from.kind === 'queue' ? 'Save Batch' : 'Save Data', dashed: from.kind === 'queue' };
  }
  if (to.kind === 'sqlite_replica') return { kind: 'sql_read', label: 'Read Data', dashed: true };
  if (to.kind === 'serverless' || to.kind === 'server') return { kind: 'compute', label: '' };
  if (from.kind === 'client' || from.kind === 'cron') {
    return { kind: 'http', label: from.kind === 'cron' ? 'Timer' : 'Request' };
  }
  return { kind: 'http', label: 'Next' };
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
    { id: 'l-c-g', from: 'client-1', to: 'gateway-1', fromPort: 'out', label: 'Request', kind: 'http' },
    { id: 'l-g-cache', from: 'gateway-1', to: 'cache-1', fromPort: 'out', label: 'Check Memory', kind: 'cache' },
    { id: 'l-cache-lb', from: 'cache-1', to: 'lb-1', fromPort: 'miss', label: 'Miss', kind: 'cache', dashed: true },
    { id: 'l-g-lb', from: 'gateway-1', to: 'lb-1', fromPort: 'out', label: 'Save / Direct', kind: 'http' },
    { id: 'l-g-q', from: 'gateway-1', to: 'queue-1', fromPort: 'out', label: 'Queue Job', kind: 'queue', dashed: true },
    { id: 'l-q-db', from: 'queue-1', to: 'sqlite-primary', fromPort: 'out', label: 'Save Batch', kind: 'sql_write', dashed: true },
    { id: 'l-db-rep', from: 'sqlite-primary', to: 'sqlite-replica', fromPort: 'wal', label: 'Sync Copy', kind: 'wal', dashed: true },
    { id: 'l-lb-fn1', from: 'lb-1', to: 'fn-1', fromPort: 'out', kind: 'compute' },
    { id: 'l-lb-fn2', from: 'lb-1', to: 'fn-2', fromPort: 'out', kind: 'compute' },
    { id: 'l-fn1-pri', from: 'fn-1', to: 'sqlite-primary', fromPort: 'out', kind: 'sql_write' },
    { id: 'l-fn1-rep', from: 'fn-1', to: 'sqlite-replica', fromPort: 'out', kind: 'sql_read', dashed: true },
    { id: 'l-fn2-pri', from: 'fn-2', to: 'sqlite-primary', fromPort: 'out', kind: 'sql_write' },
    { id: 'l-fn2-rep', from: 'fn-2', to: 'sqlite-replica', fromPort: 'out', kind: 'sql_read', dashed: true },
  ];

  return { nodes, links };
}

interface HistoryEntry {
  nodes: SpriteNode[];
  links: SimLink[];
}

interface SqliteWaitItem {
  pkt: SimPacket;
  enqueuedAt: number;
}

export class SimulationEngine {
  private mode: AppMode = 'v1_scenarios';
  private nodes: SpriteNode[] = [];
  private links: SimLink[] = [];
  private packets: SimPacket[] = [];
  private popups: FloatingPopup[] = [];
  private events: TraceEvent[] = [];
  private incidents: IncidentRecord[] = [];
  private latencySamples: number[] = [];
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private challengeState: ChallengeRuntimeState | null = null;
  private challengePoisonInjected: Set<number> = new Set();
  private completedChallenges: Record<string, number> = {};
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
  private serverlessActiveTimers: Map<string, number[]> = new Map();
  private serverActiveTimers: Map<string, number[]> = new Map();
  private sqliteWaitQueues: Map<string, SqliteWaitItem[]> = new Map();
  private activeTimers: Set<number> = new Set();
  private listeners: Set<(snap: SimulationSnapshot) => void> = new Set();
  private lastEmitPerfMs = 0;
  private stats = this.freshStats();

  constructor() {
    const v1 = createV1NodesAndLinks();
    this.nodes = v1.nodes;
    this.links = v1.links;
    try {
      const savedStars = localStorage.getItem('lsslsi_stars_v3');
      if (savedStars) this.completedChallenges = JSON.parse(savedStars);
    } catch {
      // ignore storage errors
    }
    this.log('system', 'SIM ENGINE', 'info', 'Simulator ready! Real return paths, live SQLite databases, typed ports, Undo/Redo, and Challenges.');
  }

  private freshStats() {
    return {
      totalRequests: 0,
      okResponses: 0,
      rateLimited: 0,
      authDenied: 0,
      errors: 0,
      crashes: 0,
      securityBreaches: 0,
      cacheHits: 0,
      cacheMisses: 0,
      coldStarts: 0,
      warmInvocations: 0,
      sqlReads: 0,
      sqlWrites: 0,
      walFramesSynced: 0,
      dlqQuarantined: 0,
      blobsStored: 0,
    };
  }

  private isChallengeWaveRunning(): boolean {
    return Boolean(this.challengeState && this.challengeState.status === 'running');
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

  /* ==================== UNDO / REDO & BLUEPRINTS ==================== */

  private cloneGraph(): HistoryEntry {
    return {
      nodes: JSON.parse(JSON.stringify(this.nodes)),
      links: JSON.parse(JSON.stringify(this.links)),
    };
  }

  pushHistory(): void {
    this.undoStack.push(this.cloneGraph());
    if (this.undoStack.length > 35) this.undoStack.shift();
    this.redoStack = [];
  }

  private resetTransientRuntimeMaps(): void {
    this.packets = [];
    this.pendingBootPackets.clear();
    this.serverlessActiveTimers.clear();
    this.serverActiveTimers.clear();
    this.sqliteWaitQueues.clear();
    for (const n of this.nodes) {
      if (n.kind === 'sqlite_primary' || n.kind === 'sqlite_replica') {
        sqliteEngine.ensureDb(n.id);
      }
      if (n.serverless) {
        n.serverless.activeRequests = 0;
        if (n.serverless.state === 'cold_start' || n.serverless.state === 'busy') {
          n.serverless.state = 'warm';
          n.serverless.bootRemainingMs = 0;
          n.serverless.execRemainingMs = 0;
        }
      }
      if (n.server) {
        n.server.activeRequests = 0;
        n.server.cpuPct = 8;
      }
      if (n.sqlitePrimary) {
        n.sqlitePrimary.waitingLockCount = 0;
      }
    }
  }

  undo(): boolean {
    if (this.undoStack.length === 0) return false;
    this.redoStack.push(this.cloneGraph());
    const prev = this.undoStack.pop()!;
    this.nodes = prev.nodes;
    this.links = prev.links;
    this.resetTransientRuntimeMaps();
    this.log('system', 'HISTORY', 'info', 'Undid last canvas edit (Ctrl+Z)');
    this.emit();
    return true;
  }

  redo(): boolean {
    if (this.redoStack.length === 0) return false;
    this.undoStack.push(this.cloneGraph());
    const next = this.redoStack.pop()!;
    this.nodes = next.nodes;
    this.links = next.links;
    this.resetTransientRuntimeMaps();
    this.log('system', 'HISTORY', 'info', 'Redid canvas edit (Ctrl+Y)');
    this.emit();
    return true;
  }

  exportBlueprint(): BlueprintData {
    return {
      version: 3,
      mode: this.mode,
      activeScenario: this.activeScenario,
      nodes: JSON.parse(JSON.stringify(this.nodes)),
      links: JSON.parse(JSON.stringify(this.links)),
      savedAt: new Date().toISOString(),
    };
  }

  private schedule(fn: () => void, delayMs: number): void {
    const id = window.setTimeout(() => {
      this.activeTimers.delete(id);
      fn();
    }, delayMs);
    this.activeTimers.add(id);
  }

  private clearPendingTimers(): void {
    for (const id of this.activeTimers) {
      window.clearTimeout(id);
    }
    this.activeTimers.clear();
  }

  importBlueprint(bp: BlueprintData): void {
    const safe = sanitizeBlueprint(bp);
    if (!safe) {
      this.log('system', 'BLUEPRINT', 'error', 'Rejected invalid or malformed blueprint.');
      this.emit();
      return;
    }
    this.clearPendingTimers();
    this.pushHistory();
    this.mode = safe.mode;
    this.activeScenario = safe.activeScenario;
    this.nodes = safe.nodes;
    this.links = safe.links;
    this.incidents = [];
    this.challengeState = null;
    this.resetTransientRuntimeMaps();
    this.log('system', 'BLUEPRINT', 'success', `Loaded saved blueprint (${this.nodes.length} parts, ${this.links.length} wires)!`);
    this.emit();
  }

  /* ==================== METRICS ==================== */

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

  private computeLatency(): LatencyPercentiles {
    if (this.latencySamples.length === 0) {
      return { p50: 0, p95: 0, p99: 0, sampleCount: 0 };
    }
    const sorted = [...this.latencySamples].sort((a, b) => a - b);
    const pick = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
    return {
      p50: Math.round(pick(0.5)),
      p95: Math.round(pick(0.95)),
      p99: Math.round(pick(0.99)),
      sampleCount: sorted.length,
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
      popups: this.popups.map((p) => ({ ...p })),
      events: this.events.slice(0, 90),
      incidents: this.incidents.slice(0, 15),
      cloudCost: this.computeCloudCost(),
      latency: this.computeLatency(),
      challengeState: this.challengeState ? { ...this.challengeState, checks: [...this.challengeState.checks] } : null,
      completedChallenges: { ...this.completedChallenges },
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      autoTrafficRps: this.autoTrafficRps,
      readWriteRatio: this.readWriteRatio,
      useExpressBridge: this.useExpressBridge,
      expressOnline: this.expressOnline,
      sqliteReady: sqliteEngine.isReady(),
      activeScenario: this.activeScenario,
      stats: { ...this.stats },
    };
  }

  /* ==================== MODES & CHALLENGES ==================== */

  setMode(mode: AppMode): void {
    this.clearPendingTimers();
    this.mode = mode;
    this.packets = [];
    this.popups = [];
    this.pendingBootPackets.clear();
    this.serverlessActiveTimers.clear();
    this.serverActiveTimers.clear();
    this.sqliteWaitQueues.clear();
    this.incidents = [];
    this.autoTrafficRps = 0;
    this.challengeState = null;

    if (mode === 'v2_builder') {
      this.activeScenario = 'blank_builder';
      this.nodes = [createNodeTemplate('client', 1, 130, 330, 'client-1')];
      this.links = [];
      this.log('system', 'BUILDER', 'info', 'Blank Canvas ready! Drag parts from the left Toolbox & connect OUT → IN ports.');
    } else if (mode === 'v3_challenges') {
      this.selectChallenge(CHALLENGE_LEVELS[0].id);
      return;
    } else {
      const v1 = createV1NodesAndLinks();
      this.nodes = v1.nodes;
      this.links = v1.links;
      this.activeScenario = 'sandbox';
      this.log('system', 'LAB', 'info', 'Loaded Full Backend Demo (fully editable!).');
    }
    this.emit();
  }

  selectChallenge(challengeId: string): void {
    this.clearPendingTimers();
    const ch = CHALLENGE_LEVELS.find((c) => c.id === challengeId) ?? CHALLENGE_LEVELS[0];
    this.mode = 'v3_challenges';
    this.activeScenario = ch.id;
    this.packets = [];
    this.popups = [];
    this.incidents = [];
    this.pendingBootPackets.clear();
    this.serverlessActiveTimers.clear();
    this.serverActiveTimers.clear();
    this.sqliteWaitQueues.clear();
    this.autoTrafficRps = 0;
    this.stats = this.freshStats();
    this.latencySamples = [];
    this.challengePoisonInjected.clear();

    const client = createNodeTemplate('client', 1, 110, 330, 'client-1');
    if (client.client) {
      client.client.unauthRate = ch.trafficConfig.unauthRate;
      client.client.blobRate = ch.trafficConfig.blobRate;
    }
    this.nodes = [client];
    this.links = [];
    this.readWriteRatio = ch.trafficConfig.readRatio;

    const preview = ch.evaluate(this.getSnapshot());
    this.challengeState = {
      challengeId: ch.id,
      status: 'idle',
      elapsedMs: 0,
      durationMs: ch.durationMs,
      starsEarned: 0,
      peakWaveCostUsd: 0,
      checks: preview.checks,
    };

    this.log('system', `CHALLENGE #${ch.level}`, 'info', `Loaded "${ch.title}" — build your backend, then press Start Wave!`);
    this.emit();
  }

  startChallengeWave(): void {
    if (!this.challengeState) return;
    const ch = CHALLENGE_LEVELS.find((c) => c.id === this.challengeState!.challengeId);
    if (!ch) return;

    this.clearPendingTimers();
    this.stats = this.freshStats();
    this.incidents = [];
    this.latencySamples = [];
    this.packets = [];
    this.pendingBootPackets.clear();
    this.serverlessActiveTimers.clear();
    this.serverActiveTimers.clear();
    this.sqliteWaitQueues.clear();
    this.challengePoisonInjected.clear();
    for (const n of this.nodes) {
      n.requestsHandled = 0;
      n.errorsCount = 0;
      n.usageUnits = 0;
      if (n.sqliteReplica) {
        n.sqliteReplica.totalReads = 0;
        n.sqliteReplica.readonlyCrashes = 0;
      }
      if (n.queue) n.queue.droppedCount = 0;
      if (n.blob) n.blob.storedFiles = 0;
    }

    // Ensure at least one User Device exists for the wave
    let client = this.nodes.find((n) => n.kind === 'client');
    if (!client) {
      client = createNodeTemplate('client', 1, 110, 330, 'client-1');
      this.nodes.unshift(client);
    }
    client.enabled = true;
    if (client.client) {
      client.client.unauthRate = ch.trafficConfig.unauthRate;
      client.client.blobRate = ch.trafficConfig.blobRate;
    }

    this.readWriteRatio = ch.trafficConfig.readRatio;
    this.autoTrafficRps = ch.trafficConfig.rps;
    this.running = true;
    const startCost = this.computeCloudCost().totalMonthlyUsd;
    this.challengeState = {
      challengeId: ch.id,
      status: 'running',
      elapsedMs: 0,
      durationMs: ch.durationMs,
      starsEarned: 0,
      peakWaveCostUsd: startCost,
      checks: ch.evaluate(this.getSnapshot()).checks,
    };
    this.log('system', `CHALLENGE #${ch.level}`, 'warn', `SLA Wave STARTED (${ch.trafficConfig.rps} req/s for ${ch.durationMs / 1000}s)!`);
    this.emit();
  }

  stopChallengeWave(): void {
    if (!this.challengeState) return;
    this.autoTrafficRps = 0;
    this.challengeState.status = 'idle';
    this.challengeState.elapsedMs = 0;
    this.emit();
  }

  /* ==================== BUILDER MUTATIONS ==================== */

  clearCanvas(): void {
    this.clearPendingTimers();
    this.pushHistory();
    if (this.mode !== 'v3_challenges') {
      this.mode = 'v2_builder';
      this.activeScenario = 'blank_builder';
    }
    this.nodes = [];
    this.links = [];
    this.packets = [];
    this.popups = [];
    this.incidents = [];
    this.pendingBootPackets.clear();
    this.serverlessActiveTimers.clear();
    this.serverActiveTimers.clear();
    this.sqliteWaitQueues.clear();
    this.autoTrafficRps = 0;
    this.log('system', 'BUILDER', 'warn', 'Canvas cleared! Drag parts from the Toolbox (or press Ctrl+Z to undo).');
    this.emit();
  }

  addNode(kind: NodeKind, x?: number, y?: number): SpriteNode {
    if (this.nodes.length >= MAX_BLUEPRINT_NODES) {
      this.log('system', 'BUILDER', 'warn', `Max part limit reached (${MAX_BLUEPRINT_NODES} parts) to keep simulation smooth.`);
      this.emit();
      return this.nodes[this.nodes.length - 1];
    }
    this.pushHistory();
    const existingOfKind = this.nodes.filter((n) => n.kind === kind).length;
    const count = this.nodes.length;
    const defaultX = 240 + ((count * 165) % 820);
    const defaultY = 175 + (Math.floor((count * 165) / 820) % 3) * 185;
    const node = createNodeTemplate(kind, existingOfKind + 1, x ?? defaultX, y ?? defaultY);
    this.nodes.push(node);
    if (kind === 'sqlite_primary' || kind === 'sqlite_replica') {
      sqliteEngine.ensureDb(node.id);
    }
    soundEngine.playWireSnap();
    this.log(node.id, node.label, 'success', `Placed ${node.label} on the field.`);
    this.emit();
    return node;
  }

  removeNode(nodeId: string): void {
    const target = this.getNode(nodeId);
    if (!target) return;
    if (
      this.isChallengeWaveRunning() &&
      target.kind === 'client' &&
      this.nodes.filter((n) => n.kind === 'client').length <= 1
    ) {
      this.log('system', 'CHALLENGE', 'warn', 'Cannot delete the only User Device while a Challenge Wave is running.');
      this.emit();
      return;
    }
    this.pushHistory();
    this.nodes = this.nodes.filter((n) => n.id !== nodeId);
    this.links = this.links.filter((l) => l.from !== nodeId && l.to !== nodeId);
    this.packets = this.packets.filter((p) => p.fromId !== nodeId && p.toId !== nodeId);
    this.pendingBootPackets.delete(nodeId);
    this.serverlessActiveTimers.delete(nodeId);
    this.serverActiveTimers.delete(nodeId);
    this.sqliteWaitQueues.delete(nodeId);
    if (target.kind === 'sqlite_primary' || target.kind === 'sqlite_replica') {
      sqliteEngine.removeDb(nodeId);
    }
    this.log('system', target.label, 'warn', `Deleted ${target.label} (Ctrl+Z to undo).`);
    this.emit();
  }

  addLink(fromId: string, toId: string, fromPort: PortName = 'out'): { ok: boolean; reason?: string; link?: SimLink } {
    if (fromId === toId) return { ok: false, reason: 'Cannot wire a computer directly to itself.' };
    const from = this.getNode(fromId);
    const to = this.getNode(toId);
    if (!from || !to) return { ok: false, reason: 'Node not found.' };

    const exists = this.links.some((l) => l.from === fromId && l.to === toId && (l.fromPort ?? 'out') === fromPort);
    if (exists) return { ok: false, reason: `${from.label} (${fromPort.toUpperCase()}) → ${to.label} is already wired.` };

    this.pushHistory();
    const meta = inferLinkMeta(from, to, fromPort);
    const link: SimLink = {
      id: uid('link'),
      from: fromId,
      to: toId,
      fromPort,
      kind: meta.kind,
      label: meta.label || undefined,
      dashed: meta.dashed,
    };
    this.links.push(link);
    soundEngine.playWireSnap();
    this.log(from.id, from.label, 'success', `Wired ${from.label} [${fromPort.toUpperCase()}] → ${to.label}`);
    this.emit();
    return { ok: true, link };
  }

  removeLink(linkId: string): void {
    const link = this.links.find((l) => l.id === linkId);
    if (!link) return;
    this.pushHistory();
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

  /* ==================== SETTINGS ==================== */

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
    if (this.isChallengeWaveRunning()) {
      this.log('system', 'CHALLENGE', 'warn', 'Traffic rate is locked by the active Challenge Wave.');
      this.emit();
      return;
    }
    this.autoTrafficRps = Math.max(0, Math.min(12, rps));
    this.emit();
  }

  setReadWriteRatio(ratio: number): void {
    if (this.isChallengeWaveRunning()) {
      this.log('system', 'CHALLENGE', 'warn', 'Read/Write split is locked by the active Challenge Wave.');
      this.emit();
      return;
    }
    this.readWriteRatio = Math.max(0, Math.min(1, ratio));
    this.emit();
  }

  moveNode(nodeId: string, x: number, y: number, snapGrid = false): void {
    const node = this.getNode(nodeId);
    if (!node) return;
    const nx = snapGrid ? Math.round(x / 24) * 24 : Math.round(x);
    const ny = snapGrid ? Math.round(y / 24) * 24 : Math.round(y);
    node.x = Math.max(-400, Math.min(2000, nx));
    node.y = Math.max(-250, Math.min(1300, ny));
    this.emit();
  }

  toggleNodeEnabled(nodeId: string): void {
    const node = this.getNode(nodeId);
    if (!node) return;
    node.enabled = !node.enabled;
    this.log(node.id, node.label, node.enabled ? 'success' : 'warn', node.enabled ? 'Node ONLINE' : 'Node OFFLINE');
    this.emit();
  }

  addServerlessWorker(): SpriteNode {
    const existing = this.nodes.filter((n) => n.kind === 'serverless');
    const ySlots = [195, 415, 305, 520];
    const idx = existing.length + 1;
    const node = this.addNode('serverless', 755 + (idx % 2 === 0 ? 15 : -15), ySlots[(idx - 1) % ySlots.length]);
    if (this.mode === 'v1_scenarios') {
      const lb = this.nodes.find((n) => n.kind === 'loadbalancer');
      const pri = this.nodes.find((n) => n.kind === 'sqlite_primary');
      const rep = this.nodes.find((n) => n.kind === 'sqlite_replica');
      if (lb) this.addLink(lb.id, node.id, 'out');
      if (pri) this.addLink(node.id, pri.id, 'out');
      if (rep) this.addLink(node.id, rep.id, 'out');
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
      node.serverless.execRemainingMs = 0;
      node.serverless.activeRequests = 0;
      this.serverlessActiveTimers.delete(nodeId);
      this.pendingBootPackets.delete(nodeId);
    } else {
      node.serverless.state = 'warm';
      node.serverless.bootRemainingMs = 0;
      node.serverless.idleRemainingMs = node.serverless.idleTimeoutMs;
    }
    this.emit();
  }

  flushCache(nodeId?: string): void {
    const targets = nodeId
      ? [this.getNode(nodeId)].filter((n): n is SpriteNode => Boolean(n?.cache))
      : this.nodes.filter((n) => n.cache);
    for (const cache of targets) {
      cache.cache!.entries = [];
      cache.activityFlashMs = 300;
      this.spawnPopup(cache, 'FLUSHED!', 'warn');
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
      pri.id,
      `INSERT INTO events (topic, source, payload) VALUES ('wal.checkpoint', '${escapeSqlLiteral(pri.label)}', '{"flushed":${uncheckpointed.length}}');`
    );
    this.spawnPopup(pri, `CHKPT (${uncheckpointed.length})`, 'sql');
    this.log(pri.id, pri.label, 'sql', `PRAGMA wal_checkpoint(TRUNCATE) — merged ${uncheckpointed.length} WAL frame(s)`);
    this.emit();
  }

  toggleReplicaPartition(nodeId?: string): void {
    const rep = nodeId ? this.getNode(nodeId) : this.nodes.find((n) => n.sqliteReplica);
    if (!rep?.sqliteReplica) return;
    rep.sqliteReplica.partitioned = !rep.sqliteReplica.partitioned;
    if (rep.sqliteReplica.partitioned) {
      this.spawnPopup(rep, 'PARTITIONED!', 'err');
      this.log(rep.id, rep.label, 'error', 'Network partition ENABLED — WAL sync paused!');
    } else {
      const pending = rep.sqliteReplica.pendingFrames.splice(0);
      this.spawnPopup(rep, `HEALING (${pending.length})`, 'ok');
      const primaryLink = this.links.find((l) => l.to === rep.id && this.getNode(l.from)?.kind === 'sqlite_primary');
      if (primaryLink) {
        pending.forEach((frame, idx) => {
          this.spawnPacket({
            kind: 'wal_sync',
            label: `WAL #${frame.frameId}`,
            fromId: primaryLink.from,
            toId: rep.id,
            durationMs: Math.max(420, rep.sqliteReplica!.replicationLagMs + idx * 130),
            traceId: uid('wal'),
            hops: 1,
            visitedIds: [primaryLink.from],
            callStack: [],
            isReturning: false,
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
      const items = node.queue.dlq.splice(0).map((m) => ({ ...m, attempts: 0, poison: false, errorReason: undefined }));
      node.queue.pending.push(...items);
      this.spawnPopup(node, `REPLAYED ${items.length}`, 'ok');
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
          'DLQ Has No Replay Wire',
          'You clicked Fix & Replay, but this DLQ OUT port is not wired to a Queue or SQLite Primary.',
          'Wire DLQ OUT → Message Queue IN or SQLite Primary IN.'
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
          durationMs: 440,
          traceId: uid('replay'),
          hops: 1,
          visitedIds: [node.id],
          callStack: [],
          isReturning: false,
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
      this.spawnPopup(node, `REPLAYED ${items.length}`, 'ok');
      this.emit();
    }
  }

  triggerCronNow(cronId: string): void {
    if (this.isChallengeWaveRunning()) {
      this.log('system', 'CHALLENGE', 'warn', 'Manual timer triggers are paused during a Challenge Wave.');
      this.emit();
      return;
    }
    const cron = this.getNode(cronId);
    if (cron?.cron) {
      this.fireFromCron(cron);
      this.emit();
    }
  }

  runDirectSql(nodeId: string, sql: string) {
    const res = sqliteEngine.execute(nodeId, sql);
    const node = this.getNode(nodeId);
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

    if (node?.kind === 'sqlite_primary' && isWrite && !res.error) {
      this.recordPrimaryWalFrame(node, sql, 'manual', true);
    }

    this.log(
      nodeId,
      node?.label ?? nodeId,
      res.error ? 'error' : 'sql',
      res.error ? `SQL ERROR: ${res.error}` : `Console SQL (${res.durationMs}ms): ${sql.slice(0, 72)}`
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
    fromWave?: boolean;
  }): void {
    if (this.isChallengeWaveRunning() && !options.fromWave) {
      this.log('system', 'CHALLENGE', 'warn', 'Manual requests are disabled during a Challenge Wave — stop wave to test manually.');
      this.emit();
      return;
    }
    const client =
      (options.fromNodeId ? this.getNode(options.fromNodeId) : undefined) ??
      this.nodes.find((n) => n.kind === 'client' && n.enabled) ??
      this.nodes.find((n) => n.kind === 'client');

    if (!client) {
      this.log('system', 'SIM ENGINE', 'warn', 'No Client App on the field! Drag Client Traffic from the Toolbox.');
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
        `${client.label} tried to send traffic, but nothing is wired to its OUT port.`,
        'Click/drag from Client green OUT dot to a Gateway, Auth, Router, or Compute node!'
      );
      this.emit();
      return;
    }

    const traceId = uid('req');
    client.activityFlashMs = 240;
    client.requestsHandled++;
    this.stats.totalRequests++;

    let sql = options.customSql;
    let cacheKey = options.cacheKey;
    let label = '';
    let kind: PacketKind = 'http_read';
    let path = '/orders';
    let method: 'GET' | 'POST' = 'GET';
    let fileSizeMb = 0;

    const unauth = options.unauthenticated ?? (client.client ? Math.random() < client.client.unauthRate : false);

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
      label = unauth ? 'NO-LOGIN READ' : `READ ${path}`;
      kind = 'http_read';
      method = 'GET';
    } else if (options.type === 'write') {
      const user = SAMPLE_USERS[Math.floor(Math.random() * SAMPLE_USERS.length)];
      const product = SAMPLE_ITEMS[Math.floor(Math.random() * SAMPLE_ITEMS.length)];
      sql =
        sql ||
        `INSERT INTO orders (user_handle, item, amount_cents, status) VALUES ('${user}', '${product.item}', ${product.cents}, 'paid');`;
      path = '/orders';
      label = unauth ? 'NO-LOGIN SAVE' : `SAVE ${path}`;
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
        durationMs: 420,
        traceId,
        hops: 1,
        visitedIds: [client.id],
        callStack: [client.id],
        isReturning: false,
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
          missedCacheIds: [],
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
        .then(() => dispatch('express'))
        .catch(() => dispatch());
    } else {
      dispatch();
    }
  }

  sendBurst(count = 8, mode: 'mixed' | 'writes' | 'reads' | 'async' = 'mixed'): void {
    if (this.isChallengeWaveRunning()) {
      this.log('system', 'CHALLENGE', 'warn', 'Manual Burst is disabled during an active Challenge Wave.');
      this.emit();
      return;
    }
    for (let i = 0; i < count; i++) {
      this.schedule(() => {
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
      }, i * 100);
    }
  }

  hydrateChallengeStars(starsMap: Record<string, number>): void {
    this.completedChallenges = { ...this.completedChallenges, ...starsMap };
    this.emit();
  }

  loadTutorialScenario(): void {
    this.clearPendingTimers();
    this.mode = 'v1_scenarios';
    this.activeScenario = 'tutorial_simple';
    this.challengeState = null;
    this.packets = [];
    this.popups = [];
    this.incidents = [];
    this.pendingBootPackets.clear();
    this.serverlessActiveTimers.clear();
    this.serverActiveTimers.clear();
    this.sqliteWaitQueues.clear();
    this.autoTrafficRps = 0;
    this.stats = this.freshStats();
    this.latencySamples = [];

    const nodes: SpriteNode[] = [
      createNodeTemplate('client', 1, 160, 320, 'client-1'),
      createNodeTemplate('gateway', 1, 410, 320, 'gateway-1'),
      createNodeTemplate('serverless', 1, 670, 320, 'fn-1'),
      createNodeTemplate('sqlite_primary', 1, 940, 320, 'sqlite-primary'),
    ];
    const links: SimLink[] = [
      { id: 'tut-1', from: 'client-1', to: 'gateway-1', fromPort: 'out', label: '1. Request', kind: 'http' },
      { id: 'tut-2', from: 'gateway-1', to: 'fn-1', fromPort: 'out', label: '2. Run Code', kind: 'compute' },
      { id: 'tut-3', from: 'fn-1', to: 'sqlite-primary', fromPort: 'out', label: '3. Database', kind: 'sql_write' },
    ];

    this.nodes = nodes;
    this.links = links;
    sqliteEngine.ensureDb('sqlite-primary');
    this.log(
      'system',
      'TUTORIAL',
      'success',
      'Simple Backend Tutorial loaded! Follow the 4 steps on screen to watch requests, real SQLite writes, and caching.'
    );
    this.emit();
  }

  loadScenario(scenarioId: string): void {
    this.clearPendingTimers();
    if (scenarioId === 'tutorial_simple') {
      this.loadTutorialScenario();
      return;
    }
    this.mode = 'v1_scenarios';
    this.activeScenario = scenarioId;
    this.challengeState = null;
    this.packets = [];
    this.popups = [];
    this.incidents = [];
    this.pendingBootPackets.clear();
    this.serverlessActiveTimers.clear();
    this.serverActiveTimers.clear();
    this.sqliteWaitQueues.clear();

    const v1 = createV1NodesAndLinks();
    this.nodes = v1.nodes;
    this.links = v1.links;
    sqliteEngine.ensureDb('sqlite-primary');
    sqliteEngine.ensureDb('sqlite-replica');

    const gw = this.getNode('gateway-1');
    const cache = this.getNode('cache-1');
    const rep = this.getNode('sqlite-replica');
    const q = this.getNode('queue-1');

    if (scenarioId === 'cold_start_storm') {
      if (cache?.cache) cache.cache.enabled = false;
      this.sendBurst(6, 'mixed');
    } else if (scenarioId === 'sqlite_wal_sync') {
      if (rep?.sqliteReplica) rep.sqliteReplica.partitioned = true;
      this.sendBurst(4, 'writes');
      this.schedule(() => this.sendRequest({ type: 'read', preferReplica: true, bypassCache: true }), 1400);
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
      this.sendBurst(10, 'reads');
    } else if (scenarioId === 'queue_dlq_spike') {
      if (q?.queue) q.queue.processingRateMs = 800;
      this.sendRequest({ type: 'async' });
      this.schedule(() => this.sendRequest({ type: 'async', poison: true }), 180);
      this.schedule(() => this.sendRequest({ type: 'async' }), 360);
      this.schedule(() => this.sendRequest({ type: 'async' }), 540);
    }
    this.emit();
  }

  resetSimulation(): void {
    this.clearPendingTimers();
    this.packets = [];
    this.popups = [];
    this.events = [];
    this.incidents = [];
    this.latencySamples = [];
    this.pendingBootPackets.clear();
    this.serverlessActiveTimers.clear();
    this.serverActiveTimers.clear();
    this.sqliteWaitQueues.clear();
    this.simTimeMs = 0;
    this.autoTrafficRps = 0;
    this.nextWalFrameId = 1;
    this.stats = this.freshStats();

    if (this.mode === 'v3_challenges' && this.challengeState) {
      sqliteEngine.resetDatabases();
      this.selectChallenge(this.challengeState.challengeId);
      return;
    }

    if (this.mode === 'v2_builder') {
      sqliteEngine.resetDatabases([]);
      this.nodes = [createNodeTemplate('client', 1, 130, 330, 'client-1')];
      this.links = [];
      this.activeScenario = 'blank_builder';
    } else {
      sqliteEngine.resetDatabases(['sqlite-primary', 'sqlite-replica']);
      const v1 = createV1NodesAndLinks();
      this.nodes = v1.nodes;
      this.links = v1.links;
      this.activeScenario = 'sandbox';
    }
    this.emit();
  }

  /* ==================== MAIN TICK LOOP ==================== */

  tick(realDeltaMs: number): void {
    if (!this.running || !Number.isFinite(realDeltaMs) || realDeltaMs <= 0) return;
    const dt = Math.min(realDeltaMs, 80) * this.speed;

    // Fast-path idle skip: avoid unnecessary React re-renders when canvas is completely at rest!
    const hasActivity =
      this.packets.length > 0 ||
      this.popups.length > 0 ||
      this.autoTrafficRps > 0 ||
      (this.challengeState !== null && this.challengeState.status === 'running') ||
      this.nodes.some(
        (n) =>
          n.activityFlashMs > 0 ||
          n.errorFlashMs > 0 ||
          (n.cron && n.enabled) ||
          (n.gateway && n.gateway.tokens < n.gateway.maxTokens) ||
          (n.cache && n.cache.entries.length > 0) ||
          (n.breaker && n.breaker.state === 'open') ||
          (n.serverless && n.serverless.state !== 'sleeping') ||
          (n.server && (n.server.crashedMs > 0 || n.server.activeRequests > 0)) ||
          (n.queue && n.queue.pending.length > 0) ||
          (n.sqlitePrimary && (n.sqlitePrimary.writeLockMs > 0 || n.sqlitePrimary.waitingLockCount > 0))
      );

    if (!hasActivity) return;

    this.simTimeMs += dt;

    // 0. Update floating popups
    this.popups = this.popups
      .map((p) => ({ ...p, ageMs: p.ageMs + dt }))
      .filter((p) => p.ageMs < p.maxAgeMs);

    // 1. Challenge Wave Timer & Scheduled Poison Pills
    if (this.challengeState && this.challengeState.status === 'running') {
      const ch = CHALLENGE_LEVELS.find((c) => c.id === this.challengeState!.challengeId);
      if (ch) {
        // Anti-cheat: lock traffic config & record peak monthly bill across the whole wave
        const activeClient = this.nodes.find((n) => n.kind === 'client');
        if (activeClient?.client) {
          activeClient.client.unauthRate = ch.trafficConfig.unauthRate;
          activeClient.client.blobRate = ch.trafficConfig.blobRate;
        }
        this.autoTrafficRps = ch.trafficConfig.rps;
        this.readWriteRatio = ch.trafficConfig.readRatio;
        const liveCost = this.computeCloudCost().totalMonthlyUsd;
        this.challengeState.peakWaveCostUsd = Math.max(this.challengeState.peakWaveCostUsd, liveCost);

        this.challengeState.elapsedMs += dt;
        const sec = Math.floor(this.challengeState.elapsedMs / 1000);
        if (ch.trafficConfig.injectPoisonAtSec) {
          for (const pSec of ch.trafficConfig.injectPoisonAtSec) {
            if (sec >= pSec && !this.challengePoisonInjected.has(pSec)) {
              this.challengePoisonInjected.add(pSec);
              this.sendRequest({ type: 'async', poison: true, fromWave: true });
            }
          }
        }
        const evalRes = ch.evaluate(this.getSnapshot());
        this.challengeState.checks = evalRes.checks;

        if (this.challengeState.elapsedMs >= this.challengeState.durationMs) {
          this.autoTrafficRps = 0;
          this.challengeState.status = evalRes.passed ? 'passed' : 'failed';
          this.challengeState.starsEarned = evalRes.stars;
          if (evalRes.passed) {
            soundEngine.playWin();
            const best = Math.max(this.completedChallenges[ch.id] ?? 0, evalRes.stars);
            this.completedChallenges[ch.id] = best;
            saveDb.saveChallengeStars(ch.id, best).catch(() => {});
            try {
              localStorage.setItem('lsslsi_stars_v3', JSON.stringify(this.completedChallenges));
            } catch {
              // ignore
            }
            this.log('system', `CHALLENGE #${ch.level}`, 'success', `PASSED "${ch.title}" with ${evalRes.stars}/3 stars! (Saved to SQLite)`);
          } else {
            soundEngine.playCrash();
            this.log('system', `CHALLENGE #${ch.level}`, 'error', `FAILED "${ch.title}" — check red goals & tweak your pipeline!`);
          }
        }
      }
    }

    // 2. Auto traffic generator
    if (this.autoTrafficRps > 0) {
      this.autoTrafficAccMs += dt;
      const interval = 1000 / this.autoTrafficRps;
      if (this.autoTrafficAccMs >= interval) {
        this.autoTrafficAccMs -= interval;
        const client = this.nodes.find((n) => n.kind === 'client' && n.enabled);
        const blobRoll = client?.client?.blobRate ?? 0;
        const fromWave = this.isChallengeWaveRunning();
        const roll = Math.random();
        if (roll < blobRoll) {
          this.sendRequest({ type: 'blob', fromWave });
        } else if (roll < this.readWriteRatio) {
          this.sendRequest({ type: 'read', fromWave });
        } else if (roll < this.readWriteRatio + (1 - this.readWriteRatio) * 0.72) {
          this.sendRequest({ type: 'write', fromWave });
        } else {
          this.sendRequest({ type: 'async', fromWave });
        }
      }
    }

    // 3. Per-node timers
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
        node.cache.entries = node.cache.entries.filter((e) => e.expiresAt > this.simTimeMs);
      }

      if (node.breaker && node.breaker.state === 'open') {
        node.breaker.cooldownRemainingMs -= dt;
        if (node.breaker.cooldownRemainingMs <= 0) {
          node.breaker.cooldownRemainingMs = 0;
          node.breaker.state = 'half_open';
          this.spawnPopup(node, 'HALF-OPEN', 'warn');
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
            this.spawnPopup(node, 'WARM!', 'ok');
            const queued = this.pendingBootPackets.get(node.id) ?? [];
            this.pendingBootPackets.delete(node.id);
            for (const pkt of queued) {
              if (fn.activeRequests >= fn.maxConcurrency) {
                fn.throttledCount++;
                node.errorsCount++;
                node.errorFlashMs = 450;
                soundEngine.playBlocked();
                this.spawnPopup(node, 'FN THROTTLED!', 'err');
                this.recordIncident(
                  'SERVERLESS_THROTTLED',
                  'warn',
                  node,
                  'Cloud Worker Concurrency Limit Reached',
                  `${node.label} hit its max concurrency (${fn.maxConcurrency}) after waking up and throttled excess requests.`,
                  'Add a Traffic Splitter + more Cloud Workers, or raise max concurrency.'
                );
                this.replyBack(node.id, pkt, 429, '429 FN CAP', 'response_err');
              } else {
                this.executeOnServerless(node, pkt);
              }
            }
          }
        } else if (fn.state === 'busy') {
          const timers = (this.serverlessActiveTimers.get(node.id) ?? [])
            .map((t) => t - dt)
            .filter((t) => t > 0);
          this.serverlessActiveTimers.set(node.id, timers);
          fn.activeRequests = timers.length;
          fn.execRemainingMs = timers.length > 0 ? Math.max(...timers) : 0;
          if (fn.activeRequests === 0) {
            fn.state = 'warm';
            fn.idleRemainingMs = fn.idleTimeoutMs;
          }
        } else if (fn.state === 'warm') {
          fn.idleRemainingMs -= dt;
          if (fn.idleRemainingMs <= 0) {
            fn.idleRemainingMs = 0;
            fn.state = 'sleeping';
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
            this.spawnPopup(node, 'REBOOTED', 'ok');
          }
        } else {
          const timers = (this.serverActiveTimers.get(node.id) ?? []).map((t) => t - dt).filter((t) => t > 0);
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
              (l) => l.fromPort !== 'dlq' && this.getNode(l.to)?.kind !== 'dlq'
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

      // Real SQLite Lock & busy_timeout Wait Queue!
      if (node.sqlitePrimary) {
        const db = node.sqlitePrimary;
        const waitQ = this.sqliteWaitQueues.get(node.id) ?? [];

        // Check timeouts on waiting packets
        const stillWaiting: SqliteWaitItem[] = [];
        for (const item of waitQ) {
          if (this.simTimeMs - item.enqueuedAt > db.busyTimeoutMs) {
            db.busyFailures++;
            node.errorsCount++;
            node.errorFlashMs = 450;
            soundEngine.playBlocked();
            this.spawnPopup(node, 'BUSY TIMEOUT!', 'err');
            this.replyBack(node.id, item.pkt, 500, '500 BUSY TO', 'response_err');
          } else {
            stillWaiting.push(item);
          }
        }
        this.sqliteWaitQueues.set(node.id, stillWaiting);

        if (db.writeLockMs > 0) {
          db.writeLockMs = Math.max(0, db.writeLockMs - dt);
          if (db.writeLockMs === 0) db.writeLockHolder = null;
        }

        if (db.writeLockMs === 0 && stillWaiting.length > 0) {
          const next = stillWaiting.shift()!;
          this.sqliteWaitQueues.set(node.id, stillWaiting);
          this.executeOnSqlitePrimary(node, next.pkt);
        }
        db.waitingLockCount = (this.sqliteWaitQueues.get(node.id) ?? []).length;
      }
    }

    // 4. Advance packets
    const arrived: SimPacket[] = [];
    const stillFlying: SimPacket[] = [];
    for (const pkt of this.packets) {
      pkt.progress += dt / pkt.durationMs;
      if (pkt.progress >= 1) arrived.push(pkt);
      else stillFlying.push(pkt);
    }
    this.packets = stillFlying;
    for (const pkt of arrived) this.handlePacketArrival(pkt);

    // Cap React state emissions to ~33fps during busy animation for silky performance on mobile & low-power laptops
    const nowPerf = performance.now();
    if (arrived.length > 0 || nowPerf - this.lastEmitPerfMs >= 30) {
      this.lastEmitPerfMs = nowPerf;
      this.emit();
    }
  }

  /* ==================== PACKET ARRIVAL & TRUE RETURN PATHS ==================== */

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
        : `INSERT INTO events (topic, source, payload) VALUES ('cron.tick', '${escapeSqlLiteral(cron.label)}', '{"run":${cron.cron.runsCount}}');`;

    const chosen = this.pickBestOutgoingLink(cron, out, kind);
    this.spawnPacket({
      kind,
      label: `CRON #${cron.cron.runsCount}`,
      fromId: cron.id,
      toId: chosen.to,
      durationMs: 420,
      traceId: uid('cron'),
      hops: 1,
      visitedIds: [cron.id],
      callStack: [cron.id],
      isReturning: false,
      payload: {
        method: jobType === 'read' ? 'GET' : 'POST',
        path: '/jobs/cron',
        sql,
        table: 'events',
        startedAt: this.simTimeMs,
        hasValidJwt: true,
        authVerified: true,
        passedCompute: false,
        missedCacheIds: [],
      },
    });
  }

  private handlePacketArrival(pkt: SimPacket): void {
    const dest = this.getNode(pkt.toId);
    if (!dest) return;

    // 1. TRUE RETURN-PATH HANDLING (walks hop-by-hop back up callStack!)
    if (pkt.isReturning) {
      dest.activityFlashMs = 180;

      // Path-scoped Cache-Aside population on return!
      if (
        dest.cache &&
        dest.enabled &&
        dest.cache.enabled &&
        pkt.kind === 'response_ok' &&
        pkt.payload.cacheKey &&
        pkt.payload.missedCacheIds?.includes(dest.id)
      ) {
        const key = pkt.payload.cacheKey;
        const existing = dest.cache.entries.find((e) => e.key === key);
        if (existing) {
          existing.expiresAt = this.simTimeMs + dest.cache.defaultTtlMs;
        } else {
          dest.cache.entries.unshift({
            key,
            valuePreview: pkt.payload.resultSummary ?? 'Cached response',
            expiresAt: this.simTimeMs + dest.cache.defaultTtlMs,
            ttlMs: dest.cache.defaultTtlMs,
            hits: 0,
          });
          if (dest.cache.entries.length > dest.cache.maxEntries) dest.cache.entries.pop();
        }
      }

      // Real Circuit Breaker observation of downstream responses!
      if (dest.breaker && dest.enabled) {
        if (pkt.kind === 'response_err' && (pkt.payload.statusCode ?? 500) >= 500) {
          dest.breaker.recentFailures++;
          dest.errorsCount++;
          dest.errorFlashMs = 450;
          const probeFailed = dest.breaker.state === 'half_open';
          if ((probeFailed || dest.breaker.recentFailures >= dest.breaker.failureThreshold) && dest.breaker.state !== 'open') {
            dest.breaker.state = 'open';
            dest.breaker.cooldownRemainingMs = dest.breaker.cooldownMs;
            dest.breaker.trippedCount++;
            soundEngine.playCrash();
            this.spawnPopup(dest, probeFailed ? 'PROBE FAILED!' : 'TRIPPED OPEN!', 'err');
            this.log(
              dest.id,
              dest.label,
              'error',
              probeFailed
                ? `Safety Switch HALF-OPEN probe failed — immediately re-opened for ${(dest.breaker.cooldownMs / 1000).toFixed(0)}s!`
                : `Safety Switch TRIPPED OPEN after ${dest.breaker.recentFailures} downstream 5xx errors!`
            );
          }
        } else if (pkt.kind === 'response_ok') {
          if (dest.breaker.state === 'half_open') {
            dest.breaker.state = 'closed';
            dest.breaker.recentFailures = 0;
            this.spawnPopup(dest, 'RECOVERED!', 'ok');
          } else {
            dest.breaker.recentFailures = Math.max(0, dest.breaker.recentFailures - 1);
          }
        }
      }

      if (dest.kind === 'client') {
        this.onClientReceive(dest, pkt);
        return;
      }

      // Continue walking back up callStack
      if (pkt.callStack.length > 0) {
        const nextStack = [...pkt.callStack];
        const prevHop = nextStack.pop()!;
        if (this.getNode(prevHop)) {
          this.spawnPacket({
            kind: pkt.kind,
            label: pkt.label,
            fromId: dest.id,
            toId: prevHop,
            durationMs: 240,
            traceId: pkt.traceId,
            hops: pkt.hops,
            visitedIds: pkt.visitedIds,
            callStack: nextStack,
            isReturning: true,
            payload: pkt.payload,
          });
        }
      }
      return;
    }

    // 2. LOOP DETECTION (508)
    const visits = pkt.visitedIds.filter((id) => id === dest.id).length;
    if (pkt.hops > 9 || visits >= 2) {
      dest.errorsCount++;
      dest.errorFlashMs = 700;
      dest.crashText = '508 LOOP!';
      soundEngine.playCrash();
      this.spawnPopup(dest, '508 LOOP!', 'err');
      this.recordIncident(
        'LOOP_DETECTED',
        'crash',
        dest,
        '508 Infinite Routing Loop',
        `Packet bounced in a cycle back into ${dest.label} (${pkt.hops} hops).`,
        'Cut the backward wire causing the loop so traffic flows forward.'
      );
      this.replyBack(dest.id, pkt, 508, '508 LOOP', 'response_err');
      return;
    }
    pkt.hops++;
    pkt.visitedIds = [...pkt.visitedIds, dest.id];
    dest.activityFlashMs = 240;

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
      this.replyBack(gw.id, pkt, 503, '503 GW OFF', 'response_err');
      return;
    }
    if (gw.gateway.tokens < 1) {
      gw.gateway.blockedCount++;
      gw.errorsCount++;
      gw.errorFlashMs = 420;
      this.stats.rateLimited++;
      soundEngine.playBlocked();
      this.spawnPopup(gw, '429 LIMIT!', 'err');
      this.replyBack(gw.id, pkt, 429, '429 LIMIT', 'rate_limited');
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
    this.forwardPacket(
      gw.id,
      chosen.to,
      pkt,
      pkt.kind === 'http_async' && dest?.kind === 'queue' ? 'queue_msg' : pkt.kind,
      dest?.kind === 'cache' ? `CHK ${pkt.payload.path ?? ''}` : pkt.label
    );
  }

  private onAuthReceive(auth: SpriteNode, pkt: SimPacket): void {
    if (!auth.auth || !auth.enabled) {
      this.replyBack(auth.id, pkt, 503, '503 AUTH OFF', 'response_err');
      return;
    }
    auth.requestsHandled++;
    auth.usageUnits++;

    if (auth.auth.requireJwt && pkt.payload.hasValidJwt === false) {
      auth.auth.rejectedCount++;
      auth.errorsCount++;
      auth.errorFlashMs = 420;
      this.stats.authDenied++;
      soundEngine.playBlocked();
      this.spawnPopup(auth, '401 BLOCKED!', 'warn');
      this.replyBack(auth.id, pkt, 401, '401 UNAUTH', 'auth_denied');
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
        soundEngine.playCacheHit();
        this.spawnPopup(cache, '6ms HIT!', 'ok');
        this.replyBack(cache.id, pkt, 200, '200 HIT', 'cache_hit');
        return;
      }
      cache.cache.misses++;
      this.stats.cacheMisses++;
      pkt.payload.missedCacheIds = [...(pkt.payload.missedCacheIds ?? []), cache.id];
    }

    if (out.length === 0) {
      this.handleDeadEnd(cache, pkt);
      return;
    }
    const missLinks = out.filter((l) => l.fromPort === 'miss');
    const chosen = this.pickBestOutgoingLink(cache, missLinks.length > 0 ? missLinks : out, pkt.kind, true);
    this.forwardPacket(cache.id, chosen.to, pkt, pkt.kind, isRead ? `MISS ${pkt.payload.path ?? ''}` : pkt.label);
  }

  private onRouterReceive(router: SpriteNode, pkt: SimPacket): void {
    if (!router.router || !router.enabled) {
      this.replyBack(router.id, pkt, 503, '503 RTR OFF', 'response_err');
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
      const branches = out.slice(0, 6);
      branches.forEach((link, idx) => {
        const branchPkt: SimPacket =
          idx === 0
            ? pkt
            : { ...pkt, payload: { ...pkt.payload, isBroadcastClone: true } };
        this.forwardPacket(router.id, link.to, branchPkt, pkt.kind, pkt.label);
      });
      return;
    }

    // Explicit typed ports on Method Router take priority!
    const desiredPort: PortName =
      pkt.kind === 'http_read'
        ? 'get'
        : pkt.kind === 'http_write'
        ? 'post'
        : pkt.kind === 'http_async'
        ? 'job'
        : pkt.kind === 'http_blob'
        ? 'blob'
        : 'out';

    const exactPortLinks = out.filter((l) => l.fromPort === desiredPort);
    const chosen =
      exactPortLinks.length > 0
        ? exactPortLinks[0]
        : this.pickBestOutgoingLink(router, out, pkt.kind, pkt.payload.bypassCache);

    this.forwardPacket(router.id, chosen.to, pkt, pkt.kind, pkt.label);
  }

  private onLoadBalancerReceive(lb: SpriteNode, pkt: SimPacket): void {
    if (!lb.loadBalancer || !lb.enabled) {
      this.replyBack(lb.id, pkt, 503, '503 LB OFF', 'response_err');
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
      this.replyBack(lb.id, pkt, 503, '503 NO HEALTHY', 'response_err');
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
      this.replyBack(cb.id, pkt, 503, '503 CB OFF', 'response_err');
      return;
    }
    cb.requestsHandled++;
    cb.usageUnits++;

    if (cb.breaker.state === 'open') {
      cb.errorsCount++;
      cb.errorFlashMs = 300;
      soundEngine.playBlocked();
      this.spawnPopup(cb, 'CIRCUIT OPEN', 'warn');
      this.recordIncident(
        'CIRCUIT_OPEN',
        'warn',
        cb,
        'Circuit Breaker OPEN (Fail-Fast)',
        `${cb.label} tripped open after downstream errors (${Math.ceil(cb.breaker.cooldownRemainingMs / 1000)}s left).`,
        'Wait for HALF-OPEN probe or fix the failing downstream server/DB.'
      );
      this.replyBack(cb.id, pkt, 503, '503 CB OPEN', 'response_err');
      return;
    }

    const out = this.getOutgoingLinks(cb.id);
    if (out.length === 0) {
      this.handleDeadEnd(cb, pkt);
      return;
    }
    const chosen = this.pickBestOutgoingLink(cb, out, pkt.kind);
    this.forwardPacket(cb.id, chosen.to, pkt, pkt.kind, pkt.label);
  }

  private onServerlessReceive(node: SpriteNode, pkt: SimPacket): void {
    const fn = node.serverless;
    if (!fn || !node.enabled) {
      this.replyBack(node.id, pkt, 502, '502 FN DOWN', 'response_err');
      return;
    }

    if (fn.state === 'sleeping') {
      fn.state = 'cold_start';
      fn.bootRemainingMs = fn.coldStartMs;
      fn.coldStartCount++;
      this.stats.coldStarts++;
      soundEngine.playColdStart();
      this.spawnPopup(node, 'COLD BOOT!', 'warn');
      const list = this.pendingBootPackets.get(node.id) ?? [];
      list.push(pkt);
      this.pendingBootPackets.set(node.id, list);
      return;
    }

    if (fn.state === 'cold_start') {
      const list = this.pendingBootPackets.get(node.id) ?? [];
      list.push(pkt);
      this.pendingBootPackets.set(node.id, list);
      return;
    }

    if (fn.activeRequests >= fn.maxConcurrency) {
      fn.throttledCount++;
      node.errorsCount++;
      node.errorFlashMs = 450;
      soundEngine.playBlocked();
      this.spawnPopup(node, 'FN THROTTLED!', 'err');
      this.recordIncident(
        'SERVERLESS_THROTTLED',
        'warn',
        node,
        'Serverless Concurrency Limit Reached',
        `${node.label} hit its max concurrency (${fn.maxConcurrency}) and throttled excess requests.`,
        'Add a Load Balancer + more Serverless Workers, or raise max concurrency.'
      );
      this.replyBack(node.id, pkt, 429, '429 FN CAP', 'response_err');
      return;
    }

    fn.warmHitCount++;
    this.stats.warmInvocations++;
    this.executeOnServerless(node, pkt);
  }

  private executeOnServerless(node: SpriteNode, pkt: SimPacket): void {
    const fn = node.serverless!;
    const timers = this.serverlessActiveTimers.get(node.id) ?? [];
    timers.push(210);
    this.serverlessActiveTimers.set(node.id, timers);
    fn.state = 'busy';
    fn.activeRequests = timers.length;
    fn.execRemainingMs = Math.max(...timers);
    fn.idleRemainingMs = fn.idleTimeoutMs;
    node.requestsHandled++;
    node.usageUnits++;
    pkt.payload.passedCompute = true;

    const out = this.getOutgoingLinks(node.id);
    if (out.length === 0) {
      this.replyBack(node.id, pkt, 200, '200 FN OK', 'response_ok');
      return;
    }
    this.routeFromCompute(node, out, pkt);
  }

  private onServerReceive(node: SpriteNode, pkt: SimPacket): void {
    const srv = node.server;
    if (!srv || !node.enabled) {
      this.replyBack(node.id, pkt, 502, '502 SRV OFF', 'response_err');
      return;
    }
    if (srv.crashedMs > 0) {
      node.errorsCount++;
      this.replyBack(node.id, pkt, 503, '503 OOM DOWN', 'response_err');
      return;
    }

    const timers = this.serverActiveTimers.get(node.id) ?? [];
    if (timers.length >= srv.maxConcurrency) {
      srv.crashedMs = 4200;
      srv.crashCount++;
      node.errorsCount++;
      node.errorFlashMs = 1200;
      node.crashText = 'OOM CRASH!';
      soundEngine.playCrash();
      this.spawnPopup(node, 'OOM CRASH!', 'err');
      this.recordIncident(
        'SERVER_OOM',
        'crash',
        node,
        'Always-On Server OOM Crash (100% CPU)',
        `${node.label} hit max concurrency (${srv.maxConcurrency}) and crashed! Rebooting for 4.2s.`,
        'Add a Load Balancer + 2nd Server, put a Circuit Breaker/Rate Limiter upstream, or resize VM.'
      );
      this.replyBack(node.id, pkt, 503, '503 OOM', 'response_err');
      return;
    }

    timers.push(srv.execMs);
    this.serverActiveTimers.set(node.id, timers);
    srv.activeRequests = timers.length;
    node.requestsHandled++;
    pkt.payload.passedCompute = true;

    const out = this.getOutgoingLinks(node.id);
    if (out.length === 0) {
      this.replyBack(node.id, pkt, 200, '200 SRV OK', 'response_ok');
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
      this.replyBack(qNode.id, pkt, 503, '503 Q OFF', 'response_err');
      return;
    }
    if (pkt.kind === 'http_read' || pkt.kind === 'sql_read') {
      qNode.errorsCount++;
      qNode.errorFlashMs = 650;
      qNode.crashText = 'SYNC MISMATCH!';
      soundEngine.playCrash();
      this.spawnPopup(qNode, '504 NO SYNC!', 'err');
      this.recordIncident(
        'PROTOCOL_MISMATCH',
        'crash',
        qNode,
        'Protocol Mismatch: Sync GET → Message Queue',
        `A synchronous GET read (${pkt.label}) landed in ${qNode.label}. Queues buffer async jobs—they cannot return live SELECT results!`,
        'Use a Method Router: wire GET port → Cache/Compute and JOB port → Message Queue.'
      );
      this.replyBack(qNode.id, pkt, 504, '504 NO SYNC', 'response_err');
      return;
    }

    if (qNode.queue.pending.length >= qNode.queue.maxCapacity) {
      qNode.queue.droppedCount++;
      qNode.errorsCount++;
      qNode.errorFlashMs = 700;
      qNode.crashText = 'OVERFLOW!';
      soundEngine.playCrash();
      this.spawnPopup(qNode, 'Q OVERFLOW!', 'err');
      this.recordIncident(
        'QUEUE_OVERFLOW',
        'crash',
        qNode,
        'Message Queue Overflow (100% Full)',
        `${qNode.label} filled to ${qNode.queue.maxCapacity}/${qNode.queue.maxCapacity} and dropped messages!`,
        'Wire Queue OUT → SQLite Primary (or Worker) to drain it, or raise buffer capacity.'
      );
      this.replyBack(qNode.id, pkt, 503, '503 Q FULL', 'response_err');
      return;
    }

    qNode.requestsHandled++;
    qNode.usageUnits++;
    const poison = Boolean(pkt.payload.poison || qNode.queue.failNextAsPoison);
    if (qNode.queue.failNextAsPoison) qNode.queue.failNextAsPoison = false;

    const msg: QueueMessage = {
      id: uid('msg'),
      topic: pkt.payload.path?.replace('/jobs/', '') || 'event.job',
      payload: poison ? '{"corrupt":true}' : `{"trace":"${pkt.traceId}"}`,
      sql:
        pkt.payload.sql ||
        `INSERT INTO events (topic, source, payload) VALUES ('job.done', 'async-queue', '{"trace":"${pkt.traceId}"}');`,
      attempts: 0,
      maxAttempts: 3,
      poison,
      enqueuedAt: this.simTimeMs,
    };

    qNode.queue.pending.push(msg);
    this.spawnPopup(qNode, '202 QUEUED', 'info');
    this.replyBack(qNode.id, pkt, 202, '202 QUEUED', 'response_ok');
  }

  private processQueueMessage(qNode: SpriteNode, msg: QueueMessage, consumerLinks: SimLink[]): void {
    const q = qNode.queue!;
    msg.attempts++;
    qNode.activityFlashMs = 280;

    if (msg.poison) {
      qNode.errorFlashMs = 450;
      qNode.errorsCount++;
      if (msg.attempts < msg.maxAttempts) {
        msg.errorReason = `Validation failed (attempt ${msg.attempts}/${msg.maxAttempts})`;
        q.pending.push(msg);
      } else {
        msg.errorReason = 'Poison pill exceeded max retries -> quarantined in DLQ';
        this.stats.errors++;
        const dlqLink =
          this.getOutgoingLinks(qNode.id).find((l) => l.fromPort === 'dlq') ??
          this.getOutgoingLinks(qNode.id).find((l) => this.getNode(l.to)?.kind === 'dlq');

        if (dlqLink) {
          this.spawnPacket({
            kind: 'queue_dlq',
            label: `DLQ ${msg.id.slice(-4)}`,
            fromId: qNode.id,
            toId: dlqLink.to,
            durationMs: 440,
            traceId: uid('dlq'),
            hops: 1,
            visitedIds: [qNode.id],
            callStack: [],
            isReturning: false,
            payload: { queueMsg: msg, startedAt: this.simTimeMs },
          });
        } else {
          q.dlq.unshift(msg);
          this.stats.dlqQuarantined++;
          this.spawnPopup(qNode, 'POISON→DLQ', 'err');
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
      durationMs: 480,
      traceId: uid('qflush'),
      hops: 1,
      visitedIds: [qNode.id],
      callStack: [],
      isReturning: false,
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
      soundEngine.playBlocked();
      this.recordIncident(
        'PROTOCOL_MISMATCH',
        'warn',
        dlqNode,
        'Live Traffic Wired Into DLQ',
        `${dlqNode.label} received regular ${pkt.label} traffic instead of failed queue retries.`,
        'Wire Message Queue DLQ port → Dead-Letter Queue IN.'
      );
      this.replyBack(dlqNode.id, pkt, 400, '400 DLQ ONLY', 'response_err');
      return;
    }

    dlqNode.requestsHandled++;
    dlqNode.usageUnits++;
    this.stats.dlqQuarantined++;
    if (pkt.payload.queueMsg) dlqNode.dlq.messages.unshift(pkt.payload.queueMsg);
    soundEngine.playBlocked();
    this.spawnPopup(dlqNode, 'QUARANTINED!', 'warn');
  }

  private onSqlitePrimaryReceive(pri: SpriteNode, pkt: SimPacket): void {
    const db = pri.sqlitePrimary;
    if (!db || !pri.enabled) {
      this.replyBack(pri.id, pkt, 503, '503 DB OFF', 'response_err');
      return;
    }

    if (pkt.kind === 'http_blob') {
      pri.errorsCount++;
      pri.errorFlashMs = 600;
      pri.crashText = 'BLOB IN SQL!';
      soundEngine.playBlocked();
      this.recordIncident(
        'PROTOCOL_MISMATCH',
        'warn',
        pri,
        'Heavy File Upload Sent to SQLite',
        `A ${pkt.payload.fileSizeMb ?? 3}MB upload hit ${pri.label}. Binary files bloat WAL logs!`,
        'Route uploads to Object / Blob Storage via Method Router BLOB port.'
      );
      this.replyBack(pri.id, pkt, 413, '413 TOO BIG', 'response_err');
      return;
    }

    const fromNode = this.getNode(pkt.fromId);
    if (fromNode?.kind === 'client' && !pkt.payload.passedCompute) {
      pri.errorFlashMs = 700;
      pri.crashText = 'RAW DB EXPOSED!';
      this.stats.securityBreaches++;
      soundEngine.playCrash();
      this.recordIncident(
        'DIRECT_DB_EXPOSURE',
        'crash',
        pri,
        'Security Breach: Client Wired Directly to SQLite!',
        `${fromNode.label} hit ${pri.label} directly with no Compute/Gateway/Auth layer!`,
        'Place a Serverless Worker (or Server) + Auth/Gateway between Client and SQLite.'
      );
    }

    const isWrite = pkt.kind === 'sql_write' || pkt.kind === 'http_write' || pkt.kind === 'http_async';
    if (pkt.payload.hasValidJwt === false && !pkt.payload.authVerified) {
      pri.errorFlashMs = 650;
      pri.crashText = isWrite ? 'UNAUTH WRITE!' : 'UNAUTH READ!';
      this.stats.securityBreaches++;
      soundEngine.playCrash();
      this.recordIncident(
        'UNAUTHORIZED_ACCESS',
        'crash',
        pri,
        isWrite ? 'Security Breach: Unauthenticated Database Save!' : 'Security Breach: Unauthenticated Database Read!',
        `An intruder without a valid login accessed ${pri.label} because no Login Check blocked them!`,
        'Insert a Login Check upstream to reject missing logins with 401.'
      );
    }

    // REAL SQLITE LOCKING:
    // - WAL mode: writers block other writers; readers run concurrently!
    // - DELETE (Rollback) mode: writers block BOTH writers AND readers!
    const blockedByLock = db.writeLockMs > 0 && (isWrite || db.journalMode === 'DELETE');
    if (blockedByLock) {
      db.contentionCount++;
      pri.errorFlashMs = 300;
      if (db.busyTimeoutMs === 0) {
        db.busyFailures++;
        pri.errorsCount++;
        soundEngine.playBlocked();
        this.spawnPopup(pri, '500 SQLITE_BUSY!', 'err');
        this.recordIncident(
          'SQLITE_BUSY',
          'crash',
          pri,
          '500 SQLITE_BUSY (busy_timeout = 0ms)',
          `${isWrite ? 'Write' : 'Read (blocked in Rollback mode!)'} failed immediately because ${pri.label} was locked.`,
          'Switch to WAL mode (so reads never block!) and raise PRAGMA busy_timeout above 0ms.'
        );
        this.replyBack(pri.id, pkt, 500, '500 BUSY', 'response_err');
        return;
      }

      // Queue packet to wait up to busyTimeoutMs!
      const waitQ = this.sqliteWaitQueues.get(pri.id) ?? [];
      waitQ.push({ pkt, enqueuedAt: this.simTimeMs });
      this.sqliteWaitQueues.set(pri.id, waitQ);
      db.waitingLockCount = waitQ.length;
      this.spawnPopup(pri, `LOCK WAIT (${waitQ.length})`, 'warn');
      this.recordIncident(
        'SQLITE_BUSY',
        'warn',
        pri,
        'SQLITE_BUSY Lock Queueing',
        `${isWrite ? 'Write' : 'Read (Rollback mode!)'} queued behind active lock on ${pri.label}.`,
        'Use WAL mode (unlocks concurrent reads), offload reads to Edge Replica, or buffer writes with a Queue.'
      );
      return;
    }

    this.executeOnSqlitePrimary(pri, pkt);
  }

  private executeOnSqlitePrimary(pri: SpriteNode, pkt: SimPacket): void {
    const db = pri.sqlitePrimary!;
    pri.requestsHandled++;
    pri.usageUnits++;
    const sql = pkt.payload.sql || 'SELECT COUNT(*) FROM orders;';
    const isWrite = pkt.kind === 'sql_write' || pkt.kind === 'http_write' || pkt.kind === 'http_async';

    if (isWrite) {
      db.writeLockMs = db.journalMode === 'WAL' ? 260 : 580;
      db.writeLockHolder = pkt.traceId;
      db.totalWrites++;
      db.lastSql = sql;
      this.stats.sqlWrites++;

      const res = sqliteEngine.execute(pri.id, sql);
      if (res.error) {
        pri.errorsCount++;
        pri.errorFlashMs = 450;
      } else {
        soundEngine.playSqlWrite();
        this.spawnPopup(pri, '201 WRITTEN', 'sql');
        this.log(pri.id, pri.label, 'sql', `Primary WRITE (${res.durationMs}ms, ${db.journalMode}): ${sql.slice(0, 68)}`);
        this.recordPrimaryWalFrame(pri, sql, pkt.payload.table || 'orders');

        // Invalidate caches that have write invalidation enabled
        for (const cache of this.nodes.filter((n) => n.cache?.invalidateOnWrite)) {
          if (cache.cache!.entries.length > 0) {
            cache.cache!.entries = [];
            cache.activityFlashMs = 220;
          }
        }
      }

      if (pkt.payload.originClientId) {
        this.replyBack(pri.id, pkt, res.error ? 500 : 201, res.error ? '500 SQL ERR' : '201 OK', res.error ? 'response_err' : 'response_ok');
      }
    } else {
      db.totalReads++;
      db.lastSql = sql;
      this.stats.sqlReads++;
      const res = sqliteEngine.execute(pri.id, sql);
      this.spawnPopup(pri, `SELECT (${res.rowCount}r)`, 'info');
      this.replyBack(pri.id, pkt, 200, `200 (${res.rowCount}r)`, 'response_ok', `${res.rowCount} row(s) from ${pri.label}`);
    }
  }

  private recordPrimaryWalFrame(pri: SpriteNode, sql: string, table: string, isManual = false): void {
    if (!pri.sqlitePrimary) return;

    const frame: WalFrame = {
      frameId: this.nextWalFrameId++,
      sql,
      table,
      createdAt: this.simTimeMs,
      checkpointed: pri.sqlitePrimary.journalMode === 'DELETE',
      replicated: false,
      isManual,
    };

    pri.sqlitePrimary.walFrames.unshift(frame);
    if (pri.sqlitePrimary.walFrames.length > 24) pri.sqlitePrimary.walFrames.pop();

    const uncheckpointed = pri.sqlitePrimary.walFrames.filter((f) => !f.checkpointed).length;
    if (pri.sqlitePrimary.journalMode === 'WAL' && uncheckpointed >= pri.sqlitePrimary.checkpointThreshold) {
      for (const f of pri.sqlitePrimary.walFrames) f.checkpointed = true;
      pri.sqlitePrimary.checkpointsDone++;
    }

    const walLinks = this.getOutgoingLinks(pri.id).filter(
      (l) => l.fromPort === 'wal' || this.getNode(l.to)?.kind === 'sqlite_replica'
    );
    for (const link of walLinks) {
      const rep = this.getNode(link.to);
      if (!rep?.sqliteReplica || !rep.enabled) continue;
      if (rep.sqliteReplica.partitioned) {
        rep.sqliteReplica.pendingFrames.push(frame);
      } else {
        this.spawnPacket({
          kind: 'wal_sync',
          label: `WAL #${frame.frameId}`,
          fromId: pri.id,
          toId: rep.id,
          durationMs: Math.max(380, rep.sqliteReplica.replicationLagMs),
          traceId: uid('wal'),
          hops: 1,
          visitedIds: [pri.id],
          callStack: [],
          isReturning: false,
          payload: { walFrame: frame, startedAt: this.simTimeMs },
        });
      }
    }
  }

  private onSqliteReplicaReceive(rep: SpriteNode, pkt: SimPacket): void {
    const state = rep.sqliteReplica;
    if (!state || !rep.enabled) {
      this.replyBack(rep.id, pkt, 503, '503 REP OFF', 'response_err');
      return;
    }

    if (pkt.kind === 'wal_sync' && pkt.payload.walFrame) {
      const frame = pkt.payload.walFrame;
      sqliteEngine.execute(rep.id, frame.sql);
      state.syncedFrameId = Math.max(state.syncedFrameId, frame.frameId);
      state.lastSyncAt = this.simTimeMs;
      if (!frame.isManual || !this.isChallengeWaveRunning()) {
        this.stats.walFramesSynced++;
      }
      this.spawnPopup(rep, `SYNC #${frame.frameId}`, 'sql');

      const pri = this.getNode(pkt.fromId);
      const match = pri?.sqlitePrimary?.walFrames.find((f) => f.frameId === frame.frameId);
      if (match) match.replicated = true;
      return;
    }

    const fromNode = this.getNode(pkt.fromId);
    if (fromNode?.kind === 'client' && !pkt.payload.passedCompute) {
      rep.errorFlashMs = 700;
      rep.crashText = 'RAW DB EXPOSED!';
      this.stats.securityBreaches++;
      soundEngine.playCrash();
      this.recordIncident(
        'DIRECT_DB_EXPOSURE',
        'crash',
        rep,
        'Security Breach: User Wired Directly to Read-Only Copy!',
        `${fromNode.label} hit ${rep.label} directly with no Worker/Gate/Login layer!`,
        'Place a Cloud Worker (or Always-On PC) + Login Check between User Device and Read-Only Copy.'
      );
    }

    if (pkt.payload.hasValidJwt === false && !pkt.payload.authVerified) {
      rep.errorFlashMs = 650;
      rep.crashText = 'UNAUTH READ!';
      this.stats.securityBreaches++;
      soundEngine.playCrash();
      this.recordIncident(
        'UNAUTHORIZED_ACCESS',
        'crash',
        rep,
        'Security Breach: Unauthenticated Read-Only Copy Access!',
        `An intruder without a valid login read data from ${rep.label} because no Login Check blocked them!`,
        'Insert a Login Check upstream to stop unverified requests with 401.'
      );
    }

    if (pkt.kind === 'sql_write' || pkt.kind === 'http_write' || pkt.kind === 'http_async') {
      rep.errorsCount++;
      state.readonlyCrashes++;
      rep.errorFlashMs = 950;
      rep.crashText = 'READONLY CRASH!';
      soundEngine.playCrash();
      this.spawnPopup(rep, 'READONLY CRASH!', 'err');
      this.recordIncident(
        'SQLITE_READONLY',
        'crash',
        rep,
        'SQLITE_READONLY Crash: Write Sent to Read Replica!',
        `A write mutation (${pkt.label}) landed on ${rep.label}, which is read-only!`,
        'Wire POST writes to SQLite Primary instead, and wire Primary WAL port → Replica IN.'
      );
      this.replyBack(rep.id, pkt, 500, '500 READONLY', 'response_err');
      return;
    }

    const hasWalSource = this.links.some((l) => l.to === rep.id && this.getNode(l.from)?.kind === 'sqlite_primary');
    if (!hasWalSource) {
      this.recordIncident(
        'UNSYNCED_REPLICA',
        'warn',
        rep,
        'Orphaned Read Replica (No WAL Sync Wire)',
        `${rep.label} served a read, but no SQLite Primary is wired to sync WAL frames into it!`,
        'Wire SQLite Primary WAL port → SQLite Replica IN.'
      );
    }

    rep.requestsHandled++;
    rep.usageUnits++;
    state.totalReads++;
    this.stats.sqlReads++;
    const sql = pkt.payload.sql || 'SELECT * FROM orders ORDER BY id DESC LIMIT 5;';
    const res = sqliteEngine.execute(rep.id, sql);
    const isStale = (state.partitioned && state.pendingFrames.length > 0) || !hasWalSource;
    if (isStale) state.staleReads++;

    this.spawnPopup(rep, isStale ? 'STALE READ!' : `EDGE (${res.rowCount}r)`, isStale ? 'warn' : 'ok');
    this.replyBack(rep.id, pkt, 200, isStale ? '200 STALE' : `200 (${res.rowCount}r)`, 'response_ok', `${res.rowCount} row(s) from ${rep.label}`);
  }

  private onBlobReceive(blob: SpriteNode, pkt: SimPacket): void {
    if (!blob.blob || !blob.enabled) {
      this.replyBack(blob.id, pkt, 503, '503 BLOB OFF', 'response_err');
      return;
    }
    if (pkt.kind !== 'http_blob') {
      blob.errorsCount++;
      blob.errorFlashMs = 600;
      blob.crashText = 'NOT A FILE!';
      soundEngine.playBlocked();
      this.recordIncident(
        'PROTOCOL_MISMATCH',
        'warn',
        blob,
        'SQL/JSON Request Sent to Blob Storage',
        `${blob.label} stores media files, not relational SQL queries like ${pkt.label}.`,
        'Use Method Router: BLOB port → Blob Storage, GET/POST → SQLite.'
      );
      this.replyBack(blob.id, pkt, 400, '400 NOT FILE', 'response_err');
      return;
    }

    blob.requestsHandled++;
    blob.usageUnits++;
    blob.blob.storedFiles++;
    this.stats.blobsStored++;
    blob.blob.totalMb = Number((blob.blob.totalMb + (pkt.payload.fileSizeMb ?? 2.5)).toFixed(1));
    soundEngine.playSqlWrite();
    this.spawnPopup(blob, '201 STORED', 'ok');
    this.replyBack(blob.id, pkt, 201, '201 STORED', 'response_ok');
  }

  private onClientReceive(client: SpriteNode, pkt: SimPacket): void {
    const latency = Math.max(4, Math.round(this.simTimeMs - pkt.payload.startedAt));
    client.avgLatencyMs = client.avgLatencyMs === 0 ? latency : Math.round(client.avgLatencyMs * 0.75 + latency * 0.25);

    this.latencySamples.push(latency);
    if (this.latencySamples.length > 150) this.latencySamples.shift();

    if (pkt.kind === 'rate_limited' || pkt.kind === 'auth_denied' || pkt.kind === 'response_err') {
      client.errorsCount++;
      client.errorFlashMs = 280;
      if (pkt.kind === 'response_err') this.stats.errors++;
    } else if (!pkt.payload.isBroadcastClone) {
      this.stats.okResponses++;
    }
  }

  /* ==================== ROUTING & POPUP HELPERS ==================== */

  private handleDeadEnd(node: SpriteNode, pkt: SimPacket): void {
    node.errorsCount++;
    node.errorFlashMs = 600;
    node.crashText = 'NO WIRE OUT!';
    soundEngine.playBlocked();
    this.spawnPopup(node, '502 NO ROUTE', 'err');
    this.recordIncident(
      'DEAD_END_ROUTE',
      'warn',
      node,
      `Dead End at ${node.label} (No Outgoing Wire)`,
      `${pkt.label} arrived at ${node.label}, but nothing is connected to its OUT port.`,
      `Wire ${node.label}'s OUT dot to the next computer.`
    );
    this.replyBack(node.id, pkt, 502, '502 NO ROUTE', 'response_err');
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
      const direct = byTarget((n) => n.kind !== 'cache' && n.kind !== 'queue' && n.kind !== 'dlq' && n.kind !== 'blob');
      if (direct) return direct;
    }
    const standard = byTarget((n) => n.kind !== 'dlq' && n.kind !== 'cache');
    return standard ?? links[0];
  }

  private forwardPacket(fromId: string, toId: string, pkt: SimPacket, nextKind: PacketKind, nextLabel: string): void {
    this.spawnPacket({
      kind: nextKind,
      label: nextLabel,
      fromId,
      toId,
      durationMs: 380,
      traceId: pkt.traceId,
      hops: pkt.hops,
      visitedIds: pkt.visitedIds,
      callStack: [...pkt.callStack, fromId],
      isReturning: false,
      payload: pkt.payload,
    });
  }

  private replyBack(
    fromId: string,
    pkt: SimPacket,
    statusCode: number,
    label: string,
    kind: PacketKind,
    resultSummary?: string
  ): void {
    const stack = [...pkt.callStack];
    // Pop previous hop (skip self if somehow on top)
    let prevHop = stack.pop();
    while (prevHop === fromId && stack.length > 0) prevHop = stack.pop();

    const targetId = prevHop && this.getNode(prevHop) ? prevHop : pkt.payload.originClientId;
    if (!targetId || !this.getNode(targetId)) return;

    this.spawnPacket({
      kind,
      label,
      fromId,
      toId: targetId,
      durationMs: 240,
      traceId: pkt.traceId,
      hops: pkt.hops,
      visitedIds: pkt.visitedIds,
      callStack: stack,
      isReturning: true,
      payload: { ...pkt.payload, statusCode, resultSummary: resultSummary ?? label },
    });
  }

  private spawnPopup(node: SpriteNode, text: string, tone: FloatingPopup['tone']): void {
    if (this.popups.length > 24) this.popups.shift();
    this.popups.push({
      id: uid('pop'),
      nodeId: node.id,
      x: node.x + (Math.random() * 18 - 9),
      y: node.y - 68,
      text,
      tone,
      ageMs: 0,
      maxAgeMs: 1100,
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
    if (this.packets.length > 90) this.packets.shift();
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
