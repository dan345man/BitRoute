import type {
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
    name: 'Open Sandbox',
    badge: 'FREE PLAY',
    description: 'All 8 computer sprites active on the blank field. Click any computer to inspect & tweak its backend rules.',
    stepsHint: 'Drag sprites anywhere, send reads/writes, or run live SQL on Primary & Replica.',
  },
  {
    id: 'cold_start_storm',
    name: 'Cold Start Storm',
    badge: 'SERVERLESS',
    description: 'Puts all serverless nodes to sleep, then fires a burst so you can watch cold-start boot latency vs warm pooling.',
    stepsHint: 'Watch sleeping Zzz pods wake up (~950ms cold start) then handle follow-up calls in ~40ms.',
  },
  {
    id: 'sqlite_wal_sync',
    name: 'SQLite WAL & Edge Partition',
    badge: 'SQLITE WASM',
    description: 'Partitions the Edge Replica, runs live writes on SQLite Primary (filling WAL frames), then heals so WAL frames fly across.',
    stepsHint: 'Click SQLite Primary & Replica to compare real table row counts before and after healing!',
  },
  {
    id: 'rate_limit_cache',
    name: 'Rate Limit & Cache Shield',
    badge: 'EDGE + CACHE',
    description: 'Tightens API Gateway token bucket & warms the Edge Cache. Watch cache hits short-circuit DB reads while bursts hit 429.',
    stepsHint: 'Click Edge Cache to see live TTL countdown bars and hit/miss ratios.',
  },
  {
    id: 'queue_dlq_spike',
    name: 'Async Queue & Poison Pill',
    badge: 'MESSAGING',
    description: 'Pushes async jobs plus a poison-pill event into the Message Queue. Watch retries fail into the Dead-Letter Queue (DLQ).',
    stepsHint: 'Click Message Queue to inspect the DLQ and hit Replay after fixing.',
  },
];

function uid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

function createInitialNodes(): SpriteNode[] {
  return [
    {
      id: 'client-1',
      kind: 'client',
      label: 'CLIENT BROWSER',
      subtitle: 'Traffic Generator',
      x: 92,
      y: 330,
      enabled: true,
      activityFlashMs: 0,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: 0,
    },
    {
      id: 'gateway-1',
      kind: 'gateway',
      label: 'API GATEWAY',
      subtitle: 'Token Bucket Limiter',
      x: 295,
      y: 330,
      enabled: true,
      activityFlashMs: 0,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: 12,
      gateway: {
        tokens: 14,
        maxTokens: 14,
        refillPerSec: 4,
        blockedCount: 0,
      },
    },
    {
      id: 'cache-1',
      kind: 'cache',
      label: 'EDGE CACHE',
      subtitle: 'KV TTL Store',
      x: 525,
      y: 135,
      enabled: true,
      activityFlashMs: 0,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: 6,
      cache: {
        enabled: true,
        defaultTtlMs: 12000,
        hits: 0,
        misses: 0,
        invalidateOnWrite: true,
        entries: [],
      },
    },
    {
      id: 'lb-1',
      kind: 'loadbalancer',
      label: 'LOAD BALANCER',
      subtitle: 'L7 Router',
      x: 525,
      y: 330,
      enabled: true,
      activityFlashMs: 0,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: 8,
      loadBalancer: {
        strategy: 'round_robin',
        rrIndex: 0,
        routedCounts: { 'fn-1': 0, 'fn-2': 0 },
      },
    },
    {
      id: 'fn-1',
      kind: 'serverless',
      label: 'FN WORKER #1',
      subtitle: 'us-east · 128MB',
      x: 750,
      y: 195,
      enabled: true,
      activityFlashMs: 0,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: 45,
      serverless: {
        state: 'sleeping',
        coldStartMs: 950,
        bootRemainingMs: 0,
        idleTimeoutMs: 10000,
        idleRemainingMs: 0,
        execRemainingMs: 0,
        activeRequests: 0,
        coldStartCount: 0,
        warmHitCount: 0,
        memoryMb: 128,
        region: 'us-east',
      },
    },
    {
      id: 'fn-2',
      kind: 'serverless',
      label: 'FN WORKER #2',
      subtitle: 'eu-west · 128MB',
      x: 750,
      y: 415,
      enabled: true,
      activityFlashMs: 0,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: 45,
      serverless: {
        state: 'sleeping',
        coldStartMs: 1100,
        bootRemainingMs: 0,
        idleTimeoutMs: 10000,
        idleRemainingMs: 0,
        execRemainingMs: 0,
        activeRequests: 0,
        coldStartCount: 0,
        warmHitCount: 0,
        memoryMb: 128,
        region: 'eu-west',
      },
    },
    {
      id: 'queue-1',
      kind: 'queue',
      label: 'ASYNC QUEUE',
      subtitle: 'FIFO + DLQ Worker',
      x: 525,
      y: 555,
      enabled: true,
      activityFlashMs: 0,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: 120,
      queue: {
        maxConcurrency: 1,
        processingRateMs: 900,
        processTimerMs: 0,
        pending: [],
        dlq: [],
        processedCount: 0,
        failNextAsPoison: false,
      },
    },
    {
      id: 'sqlite-primary',
      kind: 'sqlite_primary',
      label: 'SQLITE PRIMARY',
      subtitle: 'WASM · WAL Mode',
      x: 1035,
      y: 225,
      enabled: true,
      activityFlashMs: 0,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: 14,
      sqlitePrimary: {
        journalMode: 'WAL',
        writeLockMs: 0,
        writeLockHolder: null,
        writeLockQueue: 0,
        contentionCount: 0,
        walFrames: [],
        checkpointThreshold: 5,
        checkpointsDone: 0,
        totalReads: 0,
        totalWrites: 0,
        lastSql: 'SELECT * FROM orders LIMIT 5;',
      },
    },
    {
      id: 'sqlite-replica',
      kind: 'sqlite_replica',
      label: 'SQLITE REPLICA',
      subtitle: 'WASM · Edge Read',
      x: 1035,
      y: 470,
      enabled: true,
      activityFlashMs: 0,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: 9,
      sqliteReplica: {
        region: 'ap-edge',
        partitioned: false,
        replicationLagMs: 750,
        syncedFrameId: 0,
        pendingFrames: [],
        totalReads: 0,
        staleReads: 0,
        lastSyncAt: null,
      },
    },
  ];
}

function buildLinks(nodes: SpriteNode[]): SimLink[] {
  const links: SimLink[] = [
    { id: 'l-c-g', from: 'client-1', to: 'gateway-1', label: 'HTTPS', kind: 'http' },
    { id: 'l-g-cache', from: 'gateway-1', to: 'cache-1', label: 'GET Lookup', kind: 'cache' },
    { id: 'l-cache-lb', from: 'cache-1', to: 'lb-1', label: 'Cache Miss', kind: 'cache', dashed: true },
    { id: 'l-g-lb', from: 'gateway-1', to: 'lb-1', label: 'Write / Bypass', kind: 'http' },
    { id: 'l-g-q', from: 'gateway-1', to: 'queue-1', label: 'Async Job', kind: 'queue', dashed: true },
    { id: 'l-q-db', from: 'queue-1', to: 'sqlite-primary', label: 'Batch Write', kind: 'sql_write', dashed: true },
    { id: 'l-db-rep', from: 'sqlite-primary', to: 'sqlite-replica', label: 'WAL Sync', kind: 'wal', dashed: true },
  ];

  const fns = nodes.filter((n) => n.kind === 'serverless');
  for (const fn of fns) {
    links.push({ id: `l-lb-${fn.id}`, from: 'lb-1', to: fn.id, kind: 'compute' });
    links.push({ id: `l-${fn.id}-pri`, from: fn.id, to: 'sqlite-primary', kind: 'sql_write' });
    links.push({ id: `l-${fn.id}-rep`, from: fn.id, to: 'sqlite-replica', kind: 'sql_read', dashed: true });
  }

  return links;
}

export class SimulationEngine {
  private nodes: SpriteNode[] = createInitialNodes();
  private links: SimLink[] = buildLinks(this.nodes);
  private packets: SimPacket[] = [];
  private events: TraceEvent[] = [];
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
  private listeners: Set<(snap: SimulationSnapshot) => void> = new Set();
  private stats = {
    totalRequests: 0,
    okResponses: 0,
    rateLimited: 0,
    errors: 0,
    cacheHits: 0,
    cacheMisses: 0,
    coldStarts: 0,
    warmInvocations: 0,
    sqlReads: 0,
    sqlWrites: 0,
    walFramesSynced: 0,
  };

  constructor() {
    this.log('system', 'SIM ENGINE', 'info', 'Live Serverless SQLite Simulation initialized. Click any computer sprite to inspect!');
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
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  getSnapshot(): SimulationSnapshot {
    return {
      running: this.running,
      speed: this.speed,
      simTimeMs: this.simTimeMs,
      nodes: this.nodes.map((n) => ({
        ...n,
        gateway: n.gateway ? { ...n.gateway } : undefined,
        cache: n.cache ? { ...n.cache, entries: n.cache.entries.map((e) => ({ ...e })) } : undefined,
        loadBalancer: n.loadBalancer
          ? { ...n.loadBalancer, routedCounts: { ...n.loadBalancer.routedCounts } }
          : undefined,
        serverless: n.serverless ? { ...n.serverless } : undefined,
        queue: n.queue
          ? {
              ...n.queue,
              pending: n.queue.pending.map((m) => ({ ...m })),
              dlq: n.queue.dlq.map((m) => ({ ...m })),
            }
          : undefined,
        sqlitePrimary: n.sqlitePrimary
          ? { ...n.sqlitePrimary, walFrames: n.sqlitePrimary.walFrames.map((f) => ({ ...f })) }
          : undefined,
        sqliteReplica: n.sqliteReplica
          ? { ...n.sqliteReplica, pendingFrames: n.sqliteReplica.pendingFrames.map((f) => ({ ...f })) }
          : undefined,
      })),
      links: this.links,
      packets: this.packets.map((p) => ({ ...p })),
      events: this.events.slice(0, 80),
      autoTrafficRps: this.autoTrafficRps,
      readWriteRatio: this.readWriteRatio,
      useExpressBridge: this.useExpressBridge,
      expressOnline: this.expressOnline,
      sqliteReady: sqliteEngine.isReady(),
      activeScenario: this.activeScenario,
      stats: { ...this.stats },
    };
  }

  setExpressOnline(online: boolean): void {
    this.expressOnline = online;
    this.emit();
  }

  setUseExpressBridge(use: boolean): void {
    this.useExpressBridge = use;
    this.log(
      'client-1',
      'CLIENT BROWSER',
      'info',
      use ? 'Express.js HTTP Bridge ENABLED (real /api/echo roundtrips)' : 'Switched to local instant client generator'
    );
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
    node.y = Math.max(65, Math.min(665, Math.round(y)));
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

  addServerlessWorker(): SpriteNode | null {
    const existing = this.nodes.filter((n) => n.kind === 'serverless');
    if (existing.length >= 4) return null;
    const idx = existing.length + 1;
    const regions = ['us-east', 'eu-west', 'ap-south', 'sa-east'];
    const ySlots = [195, 415, 305, 520];
    const newNode: SpriteNode = {
      id: `fn-${idx}`,
      kind: 'serverless',
      label: `FN WORKER #${idx}`,
      subtitle: `${regions[(idx - 1) % regions.length]} · 128MB`,
      x: 750 + (idx % 2 === 0 ? 15 : -15),
      y: ySlots[(idx - 1) % ySlots.length],
      enabled: true,
      activityFlashMs: 350,
      errorFlashMs: 0,
      requestsHandled: 0,
      errorsCount: 0,
      avgLatencyMs: 45,
      serverless: {
        state: 'sleeping',
        coldStartMs: 900 + idx * 100,
        bootRemainingMs: 0,
        idleTimeoutMs: 10000,
        idleRemainingMs: 0,
        execRemainingMs: 0,
        activeRequests: 0,
        coldStartCount: 0,
        warmHitCount: 0,
        memoryMb: 128,
        region: regions[(idx - 1) % regions.length],
      },
    };
    this.nodes.push(newNode);
    const lb = this.getNode('lb-1');
    if (lb?.loadBalancer) {
      lb.loadBalancer.routedCounts[newNode.id] = 0;
    }
    this.links = buildLinks(this.nodes);
    this.log(newNode.id, newNode.label, 'success', `Scaled out new serverless function container (${newNode.subtitle})`);
    this.emit();
    return newNode;
  }

  removeServerlessWorker(nodeId: string): void {
    const fns = this.nodes.filter((n) => n.kind === 'serverless');
    if (fns.length <= 1) return;
    this.nodes = this.nodes.filter((n) => n.id !== nodeId);
    this.packets = this.packets.filter((p) => p.fromId !== nodeId && p.toId !== nodeId);
    this.pendingBootPackets.delete(nodeId);
    this.links = buildLinks(this.nodes);
    this.log(nodeId, nodeId.toUpperCase(), 'warn', 'Serverless worker removed from pool');
    this.emit();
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

  flushCache(): void {
    const cache = this.getNode('cache-1');
    if (!cache?.cache) return;
    const cleared = cache.cache.entries.length;
    cache.cache.entries = [];
    cache.activityFlashMs = 300;
    this.log('cache-1', 'EDGE CACHE', 'warn', `Flushed ${cleared} cached key(s)`);
    this.emit();
  }

  triggerWalCheckpoint(): void {
    const pri = this.getNode('sqlite-primary');
    if (!pri?.sqlitePrimary) return;
    const uncheckpointed = pri.sqlitePrimary.walFrames.filter((f) => !f.checkpointed);
    for (const frame of uncheckpointed) {
      frame.checkpointed = true;
    }
    pri.sqlitePrimary.checkpointsDone++;
    pri.activityFlashMs = 450;
    sqliteEngine.execute('primary', `INSERT INTO events (topic, source, payload) VALUES ('wal.checkpoint', 'sqlite-primary', '{"flushed":${uncheckpointed.length}}');`);
    this.log(
      'sqlite-primary',
      'SQLITE PRIMARY',
      'sql',
      `PRAGMA wal_checkpoint(TRUNCATE) — merged ${uncheckpointed.length} WAL frame(s) into main DB pages`
    );
    this.emit();
  }

  toggleReplicaPartition(): void {
    const rep = this.getNode('sqlite-replica');
    if (!rep?.sqliteReplica) return;
    rep.sqliteReplica.partitioned = !rep.sqliteReplica.partitioned;
    if (rep.sqliteReplica.partitioned) {
      this.log('sqlite-replica', 'SQLITE REPLICA', 'error', 'Network partition ENABLED — WAL sync paused, reads may be stale!');
    } else {
      const pending = rep.sqliteReplica.pendingFrames.splice(0);
      this.log(
        'sqlite-replica',
        'SQLITE REPLICA',
        'success',
        `Network healed! Catching up ${pending.length} queued WAL frame(s)...`
      );
      pending.forEach((frame, idx) => {
        this.spawnPacket({
          kind: 'wal_sync',
          label: `WAL #${frame.frameId}`,
          fromId: 'sqlite-primary',
          toId: 'sqlite-replica',
          durationMs: Math.max(450, rep.sqliteReplica!.replicationLagMs + idx * 140),
          traceId: uid('wal'),
          payload: { walFrame: frame, startedAt: this.simTimeMs },
        });
      });
    }
    this.emit();
  }

  replayDlq(): void {
    const q = this.getNode('queue-1');
    if (!q?.queue || q.queue.dlq.length === 0) return;
    const count = q.queue.dlq.length;
    const items = q.queue.dlq.splice(0).map((m) => ({
      ...m,
      attempts: 0,
      poison: false,
      errorReason: undefined,
    }));
    q.queue.pending.push(...items);
    q.activityFlashMs = 350;
    this.log('queue-1', 'ASYNC QUEUE', 'success', `Replayed ${count} DLQ message(s) back into main FIFO queue (poison cleared)`);
    this.emit();
  }

  runDirectSql(target: 'primary' | 'replica', sql: string) {
    const res = sqliteEngine.execute(target, sql);
    const node = this.getNode(target === 'primary' ? 'sqlite-primary' : 'sqlite-replica');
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

    if (target === 'primary' && isWrite && !res.error) {
      this.recordPrimaryWalFrame(sql, 'manual');
    }

    this.log(
      target === 'primary' ? 'sqlite-primary' : 'sqlite-replica',
      target === 'primary' ? 'SQLITE PRIMARY' : 'SQLITE REPLICA',
      res.error ? 'error' : 'sql',
      res.error ? `SQL ERROR: ${res.error}` : `Console SQL (${res.durationMs}ms): ${sql.slice(0, 75)}`
    );
    this.emit();
    return res;
  }

  sendRequest(options: {
    type: 'read' | 'write' | 'async';
    customSql?: string;
    cacheKey?: string;
    bypassCache?: boolean;
    preferReplica?: boolean;
    poison?: boolean;
  }): void {
    const client = this.getNode('client-1');
    if (!client) return;

    const traceId = uid('req');
    client.activityFlashMs = 280;
    client.requestsHandled++;
    this.stats.totalRequests++;

    let sql = options.customSql;
    let cacheKey = options.cacheKey;
    let label = '';
    let kind: PacketKind = 'http_read';
    let path = '/api/orders';
    let method: 'GET' | 'POST' = 'GET';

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
      label = `GET ${path}`;
      kind = 'http_read';
      method = 'GET';
    } else if (options.type === 'write') {
      const user = SAMPLE_USERS[Math.floor(Math.random() * SAMPLE_USERS.length)];
      const product = SAMPLE_ITEMS[Math.floor(Math.random() * SAMPLE_ITEMS.length)];
      sql =
        sql ||
        `INSERT INTO orders (user_handle, item, amount_cents, status) VALUES ('${user}', '${product.item}', ${product.cents}, 'paid');`;
      path = '/orders';
      label = `POST ${path}`;
      kind = 'http_write';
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

    const dispatch = (extraDelayLabel?: string) => {
      this.spawnPacket({
        kind,
        label: extraDelayLabel ? `${label} (Express)` : label,
        fromId: 'client-1',
        toId: 'gateway-1',
        durationMs: 520,
        traceId,
        payload: {
          method,
          path,
          cacheKey,
          sql,
          table: options.type === 'async' ? 'events' : 'orders',
          originClientId: 'client-1',
          startedAt: this.simTimeMs,
          bypassCache: options.bypassCache,
          preferReplica: options.preferReplica ?? true,
          viaExpress: this.useExpressBridge && this.expressOnline,
          poison: options.poison,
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
          this.log('client-1', 'EXPRESS BRIDGE', 'info', `Real Express HTTP 200 (${data.serverLatencyMs ?? 1}ms) -> ${method} ${path}`);
          dispatch('express');
        })
        .catch(() => {
          dispatch();
        });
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
      }, i * 110);
    }
  }

  loadScenario(scenarioId: string): void {
    this.activeScenario = scenarioId;
    this.packets = [];
    this.pendingBootPackets.clear();

    const gw = this.getNode('gateway-1');
    const cache = this.getNode('cache-1');
    const rep = this.getNode('sqlite-replica');
    const q = this.getNode('queue-1');

    if (gw?.gateway) {
      gw.gateway.maxTokens = 14;
      gw.gateway.tokens = 14;
      gw.gateway.refillPerSec = 4;
    }
    if (cache?.cache) {
      cache.cache.enabled = true;
      cache.cache.defaultTtlMs = 12000;
    }
    if (rep?.sqliteReplica && rep.sqliteReplica.partitioned) {
      rep.sqliteReplica.partitioned = false;
      rep.sqliteReplica.pendingFrames = [];
    }

    if (scenarioId === 'cold_start_storm') {
      this.nodes
        .filter((n) => n.kind === 'serverless')
        .forEach((n) => {
          if (n.serverless) {
            n.serverless.state = 'sleeping';
            n.serverless.idleRemainingMs = 0;
            n.serverless.bootRemainingMs = 0;
          }
        });
      if (cache?.cache) cache.cache.enabled = false;
      this.log('system', 'SCENARIO', 'warn', 'Cold Start Storm: All serverless workers forced to SLEEP, cache bypassed. Firing burst!');
      this.sendBurst(6, 'mixed');
    } else if (scenarioId === 'sqlite_wal_sync') {
      if (rep?.sqliteReplica) {
        rep.sqliteReplica.partitioned = true;
      }
      this.log(
        'system',
        'SCENARIO',
        'sql',
        'SQLite WAL & Partition: Edge Replica PARTITIONED! Sending 4 real SQL writes to Primary, then click Replica to heal & sync!'
      );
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
      if (q?.queue) {
        q.queue.processingRateMs = 800;
      }
      this.log('system', 'SCENARIO', 'warn', 'Async Queue & Poison Pill: Enqueuing 4 normal jobs + 1 poison pill!');
      this.sendRequest({ type: 'async' });
      window.setTimeout(() => this.sendRequest({ type: 'async', poison: true }), 180);
      window.setTimeout(() => this.sendRequest({ type: 'async' }), 360);
      window.setTimeout(() => this.sendRequest({ type: 'async' }), 540);
    } else {
      this.log('system', 'SCENARIO', 'info', 'Open Sandbox ready. Click any computer sprite or fire requests from the top bar.');
    }

    this.emit();
  }

  resetSimulation(): void {
    sqliteEngine.resetDatabases();
    this.nodes = createInitialNodes();
    this.links = buildLinks(this.nodes);
    this.packets = [];
    this.events = [];
    this.pendingBootPackets.clear();
    this.simTimeMs = 0;
    this.autoTrafficRps = 0;
    this.activeScenario = 'sandbox';
    this.nextWalFrameId = 1;
    this.stats = {
      totalRequests: 0,
      okResponses: 0,
      rateLimited: 0,
      errors: 0,
      cacheHits: 0,
      cacheMisses: 0,
      coldStarts: 0,
      warmInvocations: 0,
      sqlReads: 0,
      sqlWrites: 0,
      walFramesSynced: 0,
    };
    this.log('system', 'SIM ENGINE', 'info', 'Simulation and both WASM SQLite databases reset to fresh seed state.');
    this.emit();
  }

  /** Advance simulation by real deltaMs */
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
        const roll = Math.random();
        if (roll < this.readWriteRatio) {
          this.sendRequest({ type: 'read' });
        } else if (roll < this.readWriteRatio + (1 - this.readWriteRatio) * 0.75) {
          this.sendRequest({ type: 'write' });
        } else {
          this.sendRequest({ type: 'async' });
        }
      }
    }

    // 2. Update node timers & states
    for (const node of this.nodes) {
      if (node.activityFlashMs > 0) node.activityFlashMs = Math.max(0, node.activityFlashMs - dt);
      if (node.errorFlashMs > 0) node.errorFlashMs = Math.max(0, node.errorFlashMs - dt);

      if (node.gateway) {
        const refill = (node.gateway.refillPerSec * dt) / 1000;
        node.gateway.tokens = Math.min(node.gateway.maxTokens, node.gateway.tokens + refill);
      }

      if (node.cache) {
        const before = node.cache.entries.length;
        node.cache.entries = node.cache.entries.filter((e) => e.expiresAt > this.simTimeMs);
        if (before !== node.cache.entries.length) {
          this.log('cache-1', 'EDGE CACHE', 'info', `Evicted ${before - node.cache.entries.length} expired TTL key(s)`);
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
            this.log(node.id, node.label, 'success', `Cold start complete (${fn.coldStartMs}ms)! Worker is now WARM.`);
            const queued = this.pendingBootPackets.get(node.id) ?? [];
            this.pendingBootPackets.delete(node.id);
            for (const pkt of queued) {
              this.executeOnServerless(node, pkt);
            }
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
            this.log(node.id, node.label, 'info', 'Idle timeout reached — scaled down to 0 (SLEEPING)');
          }
        }
      }

      if (node.queue && node.enabled) {
        const q = node.queue;
        if (q.pending.length > 0) {
          q.processTimerMs += dt;
          if (q.processTimerMs >= q.processingRateMs) {
            q.processTimerMs = 0;
            const msg = q.pending.shift()!;
            this.processQueueMessage(node, msg);
          }
        } else {
          q.processTimerMs = 0;
        }
      }

      if (node.sqlitePrimary) {
        if (node.sqlitePrimary.writeLockMs > 0) {
          node.sqlitePrimary.writeLockMs = Math.max(0, node.sqlitePrimary.writeLockMs - dt);
          if (node.sqlitePrimary.writeLockMs === 0) {
            node.sqlitePrimary.writeLockHolder = null;
          }
        }
      }
    }

    // 3. Advance packets along links
    const arrived: SimPacket[] = [];
    const stillFlying: SimPacket[] = [];

    for (const pkt of this.packets) {
      pkt.progress += dt / pkt.durationMs;
      if (pkt.progress >= 1) {
        arrived.push(pkt);
      } else {
        stillFlying.push(pkt);
      }
    }
    this.packets = stillFlying;

    for (const pkt of arrived) {
      this.handlePacketArrival(pkt);
    }

    this.emit();
  }

  private handlePacketArrival(pkt: SimPacket): void {
    const dest = this.getNode(pkt.toId);
    if (!dest) return;

    dest.activityFlashMs = 260;

    if (dest.kind === 'gateway') {
      this.onGatewayReceive(dest, pkt);
    } else if (dest.kind === 'cache') {
      this.onCacheReceive(dest, pkt);
    } else if (dest.kind === 'loadbalancer') {
      this.onLoadBalancerReceive(dest, pkt);
    } else if (dest.kind === 'serverless') {
      this.onServerlessReceive(dest, pkt);
    } else if (dest.kind === 'queue') {
      this.onQueueReceive(dest, pkt);
    } else if (dest.kind === 'sqlite_primary') {
      this.onSqlitePrimaryReceive(dest, pkt);
    } else if (dest.kind === 'sqlite_replica') {
      this.onSqliteReplicaReceive(dest, pkt);
    } else if (dest.kind === 'client') {
      this.onClientReceive(dest, pkt);
    }
  }

  private onGatewayReceive(gw: SpriteNode, pkt: SimPacket): void {
    if (!gw.gateway || !gw.enabled) {
      this.replyToClient(gw.id, pkt, 503, 'Gateway Offline', 'response_err');
      return;
    }

    if (gw.gateway.tokens < 1) {
      gw.gateway.blockedCount++;
      gw.errorsCount++;
      gw.errorFlashMs = 420;
      this.stats.rateLimited++;
      this.log(gw.id, gw.label, 'error', `429 Too Many Requests — token bucket empty for ${pkt.label}`);
      this.spawnPacket({
        kind: 'rate_limited',
        label: '429 LIMIT',
        fromId: gw.id,
        toId: 'client-1',
        durationMs: 420,
        traceId: pkt.traceId,
        payload: { ...pkt.payload, statusCode: 429, resultSummary: 'Rate limited' },
      });
      return;
    }

    gw.gateway.tokens -= 1;
    gw.requestsHandled++;

    if (pkt.kind === 'http_async') {
      this.spawnPacket({
        kind: 'queue_msg',
        label: pkt.label,
        fromId: gw.id,
        toId: 'queue-1',
        durationMs: 520,
        traceId: pkt.traceId,
        payload: pkt.payload,
      });
      return;
    }

    const cache = this.getNode('cache-1');
    if (pkt.kind === 'http_read' && cache?.enabled && cache.cache?.enabled && !pkt.payload.bypassCache) {
      this.spawnPacket({
        kind: 'http_read',
        label: `CHK ${pkt.payload.path}`,
        fromId: gw.id,
        toId: 'cache-1',
        durationMs: 430,
        traceId: pkt.traceId,
        payload: pkt.payload,
      });
    } else {
      this.spawnPacket({
        kind: pkt.kind,
        label: pkt.label,
        fromId: gw.id,
        toId: 'lb-1',
        durationMs: 420,
        traceId: pkt.traceId,
        payload: pkt.payload,
      });
    }
  }

  private onCacheReceive(cache: SpriteNode, pkt: SimPacket): void {
    if (!cache.cache) return;
    cache.requestsHandled++;
    const key = pkt.payload.cacheKey || 'GET:/orders';
    const hit = cache.cache.entries.find((e) => e.key === key && e.expiresAt > this.simTimeMs);

    if (hit) {
      hit.hits++;
      cache.cache.hits++;
      this.stats.cacheHits++;
      this.log(cache.id, cache.label, 'success', `CACHE HIT [${key}] — returned in ~6ms (DB skipped!)`);
      this.spawnPacket({
        kind: 'cache_hit',
        label: '200 HIT',
        fromId: cache.id,
        toId: 'client-1',
        durationMs: 480,
        traceId: pkt.traceId,
        payload: { ...pkt.payload, statusCode: 200, resultSummary: hit.valuePreview },
      });
    } else {
      cache.cache.misses++;
      this.stats.cacheMisses++;
      this.log(cache.id, cache.label, 'warn', `CACHE MISS [${key}] — forwarding to Load Balancer`);
      this.spawnPacket({
        kind: 'http_read',
        label: `MISS ${pkt.payload.path}`,
        fromId: cache.id,
        toId: 'lb-1',
        durationMs: 420,
        traceId: pkt.traceId,
        payload: pkt.payload,
      });
    }
  }

  private onLoadBalancerReceive(lb: SpriteNode, pkt: SimPacket): void {
    if (!lb.loadBalancer || !lb.enabled) {
      this.replyToClient(lb.id, pkt, 503, 'LB Offline', 'response_err');
      return;
    }

    const candidates = this.nodes.filter((n) => n.kind === 'serverless' && n.enabled && n.serverless);
    if (candidates.length === 0) {
      lb.errorsCount++;
      lb.errorFlashMs = 450;
      this.replyToClient(lb.id, pkt, 503, 'No healthy workers', 'response_err');
      return;
    }

    let chosen: SpriteNode;
    if (lb.loadBalancer.strategy === 'least_busy') {
      chosen = [...candidates].sort(
        (a, b) => (a.serverless!.activeRequests ?? 0) - (b.serverless!.activeRequests ?? 0)
      )[0];
    } else {
      chosen = candidates[lb.loadBalancer.rrIndex % candidates.length];
      lb.loadBalancer.rrIndex = (lb.loadBalancer.rrIndex + 1) % candidates.length;
    }

    lb.requestsHandled++;
    lb.loadBalancer.routedCounts[chosen.id] = (lb.loadBalancer.routedCounts[chosen.id] ?? 0) + 1;

    this.spawnPacket({
      kind: pkt.kind,
      label: pkt.label,
      fromId: lb.id,
      toId: chosen.id,
      durationMs: 440,
      traceId: pkt.traceId,
      payload: pkt.payload,
    });
  }

  private onServerlessReceive(node: SpriteNode, pkt: SimPacket): void {
    const fn = node.serverless;
    if (!fn || !node.enabled) {
      this.replyToClient(node.id, pkt, 502, 'Worker down', 'response_err');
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

    const isWrite = pkt.kind === 'http_write';
    const replica = this.getNode('sqlite-replica');
    const targetDbId = !isWrite && pkt.payload.preferReplica && replica?.enabled ? 'sqlite-replica' : 'sqlite-primary';

    this.spawnPacket({
      kind: isWrite ? 'sql_write' : 'sql_read',
      label: isWrite ? 'SQL INSERT' : 'SQL SELECT',
      fromId: node.id,
      toId: targetDbId,
      durationMs: 460,
      traceId: pkt.traceId,
      payload: pkt.payload,
    });
  }

  private onQueueReceive(qNode: SpriteNode, pkt: SimPacket): void {
    if (!qNode.queue) return;
    qNode.requestsHandled++;
    const poison = Boolean(pkt.payload.poison || qNode.queue.failNextAsPoison);
    if (qNode.queue.failNextAsPoison) {
      qNode.queue.failNextAsPoison = false;
    }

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
    this.log(qNode.id, qNode.label, 'info', `Enqueued ${msg.topic} (depth: ${qNode.queue.pending.length})`);

    // Immediately ACK 202 Accepted to client (core async queue pattern!)
    this.spawnPacket({
      kind: 'response_ok',
      label: '202 QUEUED',
      fromId: qNode.id,
      toId: 'client-1',
      durationMs: 460,
      traceId: pkt.traceId,
      payload: { ...pkt.payload, statusCode: 202, resultSummary: `Queued ${msg.id}` },
    });
  }

  private processQueueMessage(qNode: SpriteNode, msg: QueueMessage): void {
    const q = qNode.queue!;
    msg.attempts++;
    qNode.activityFlashMs = 300;

    if (msg.poison) {
      qNode.errorFlashMs = 450;
      qNode.errorsCount++;
      if (msg.attempts < msg.maxAttempts) {
        msg.errorReason = `Schema validation failed (attempt ${msg.attempts}/${msg.maxAttempts})`;
        q.pending.push(msg);
        this.log(qNode.id, qNode.label, 'warn', `Retry ${msg.attempts}/${msg.maxAttempts} for ${msg.id} (${msg.topic})`);
      } else {
        msg.errorReason = 'Poison pill exceeded max retries -> moved to DLQ';
        q.dlq.unshift(msg);
        this.stats.errors++;
        this.log(qNode.id, qNode.label, 'error', `Moved ${msg.id} to Dead-Letter Queue (DLQ size: ${q.dlq.length})`);
      }
      return;
    }

    q.processedCount++;
    this.spawnPacket({
      kind: 'sql_write',
      label: `FLUSH ${msg.topic.slice(0, 8)}`,
      fromId: qNode.id,
      toId: 'sqlite-primary',
      durationMs: 560,
      traceId: uid('qflush'),
      payload: {
        sql: msg.sql,
        table: 'events',
        startedAt: this.simTimeMs,
        queueMsg: msg,
      },
    });
  }

  private onSqlitePrimaryReceive(pri: SpriteNode, pkt: SimPacket): void {
    const db = pri.sqlitePrimary;
    if (!db || !pri.enabled) {
      this.replyToClient(pri.id, pkt, 503, 'SQLite Primary Offline', 'response_err');
      return;
    }

    pri.requestsHandled++;
    const sql = pkt.payload.sql || 'SELECT COUNT(*) FROM orders;';
    const isWrite = pkt.kind === 'sql_write';

    if (isWrite) {
      if (db.writeLockMs > 0) {
        db.contentionCount++;
        pri.errorFlashMs = 260;
        this.log(
          pri.id,
          pri.label,
          'warn',
          `SQLITE_BUSY lock contention! Serializing write behind ${db.writeLockHolder ?? 'active txn'} (${db.journalMode} mode)`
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
        this.log(pri.id, pri.label, 'sql', `Primary WRITE (${res.durationMs}ms, ${db.journalMode}): ${sql.slice(0, 72)}`);
        this.recordPrimaryWalFrame(sql, pkt.payload.table || 'orders');

        // Invalidate cache if enabled
        const cache = this.getNode('cache-1');
        if (cache?.cache?.invalidateOnWrite && cache.cache.entries.length > 0) {
          cache.cache.entries = [];
          cache.activityFlashMs = 260;
          this.log('cache-1', 'EDGE CACHE', 'info', 'Cache invalidated after SQLite Primary write');
        }
      }

      if (pkt.payload.originClientId) {
        this.replyToClient(pri.id, pkt, res.error ? 500 : 201, res.error ? 'SQL Err' : '201 WRITTEN', res.error ? 'response_err' : 'response_ok');
      }
    } else {
      // Read on primary
      db.totalReads++;
      db.lastSql = sql;
      this.stats.sqlReads++;
      const res = sqliteEngine.execute('primary', sql);
      this.populateCacheFromRead(pkt, `${res.rowCount} row(s) from Primary`);
      this.log(pri.id, pri.label, 'sql', `Primary READ (${res.durationMs}ms, ${res.rowCount} rows)`);
      this.replyToClient(pri.id, pkt, 200, `200 (${res.rowCount}r)`, 'response_ok');
    }
  }

  private recordPrimaryWalFrame(sql: string, table: string): void {
    const pri = this.getNode('sqlite-primary');
    const rep = this.getNode('sqlite-replica');
    if (!pri?.sqlitePrimary) return;

    const frame: WalFrame = {
      frameId: this.nextWalFrameId++,
      sql,
      table,
      createdAt: this.simTimeMs,
      checkpointed: pri.sqlitePrimary.journalMode === 'DELETE',
      replicated: false,
    };

    pri.sqlitePrimary.walFrames.unshift(frame);
    if (pri.sqlitePrimary.walFrames.length > 24) {
      pri.sqlitePrimary.walFrames.pop();
    }

    const uncheckpointed = pri.sqlitePrimary.walFrames.filter((f) => !f.checkpointed).length;
    if (pri.sqlitePrimary.journalMode === 'WAL' && uncheckpointed >= pri.sqlitePrimary.checkpointThreshold) {
      for (const f of pri.sqlitePrimary.walFrames) f.checkpointed = true;
      pri.sqlitePrimary.checkpointsDone++;
      this.log(pri.id, pri.label, 'info', `Auto-checkpoint reached (${pri.sqlitePrimary.checkpointThreshold} WAL frames merged)`);
    }

    if (rep?.sqliteReplica && rep.enabled) {
      if (rep.sqliteReplica.partitioned) {
        rep.sqliteReplica.pendingFrames.push(frame);
        this.log(
          rep.id,
          rep.label,
          'warn',
          `WAL Frame #${frame.frameId} buffered (${rep.sqliteReplica.pendingFrames.length} behind primary — partitioned)`
        );
      } else {
        this.spawnPacket({
          kind: 'wal_sync',
          label: `WAL #${frame.frameId}`,
          fromId: 'sqlite-primary',
          toId: 'sqlite-replica',
          durationMs: Math.max(420, rep.sqliteReplica.replicationLagMs),
          traceId: uid('wal'),
          payload: { walFrame: frame, startedAt: this.simTimeMs },
        });
      }
    }
  }

  private onSqliteReplicaReceive(rep: SpriteNode, pkt: SimPacket): void {
    const state = rep.sqliteReplica;
    if (!state || !rep.enabled) {
      this.replyToClient(rep.id, pkt, 503, 'Replica Offline', 'response_err');
      return;
    }

    if (pkt.kind === 'wal_sync' && pkt.payload.walFrame) {
      const frame = pkt.payload.walFrame;
      const res = sqliteEngine.execute('replica', frame.sql);
      state.syncedFrameId = Math.max(state.syncedFrameId, frame.frameId);
      state.lastSyncAt = this.simTimeMs;
      this.stats.walFramesSynced++;

      const pri = this.getNode('sqlite-primary');
      const match = pri?.sqlitePrimary?.walFrames.find((f) => f.frameId === frame.frameId);
      if (match) match.replicated = true;

      this.log(
        rep.id,
        rep.label,
        res.error ? 'error' : 'success',
        res.error
          ? `WAL #${frame.frameId} apply error: ${res.error}`
          : `Applied WAL Frame #${frame.frameId} to Edge Replica SQLite WASM`
      );
      return;
    }

    // Read query on Edge Replica
    rep.requestsHandled++;
    state.totalReads++;
    this.stats.sqlReads++;
    const sql = pkt.payload.sql || 'SELECT * FROM orders ORDER BY id DESC LIMIT 5;';
    const res = sqliteEngine.execute('replica', sql);
    const isStale = state.partitioned && state.pendingFrames.length > 0;
    if (isStale) {
      state.staleReads++;
    }

    this.populateCacheFromRead(pkt, `${res.rowCount} row(s) from Edge Replica`);
    this.log(
      rep.id,
      rep.label,
      isStale ? 'warn' : 'sql',
      `Replica READ (${res.durationMs}ms, ${res.rowCount} rows)${isStale ? ` [STALE: ${state.pendingFrames.length} WAL behind!]` : ''}`
    );
    this.replyToClient(rep.id, pkt, 200, isStale ? '200 STALE' : `200 (${res.rowCount}r)`, 'response_ok');
  }

  private populateCacheFromRead(pkt: SimPacket, preview: string): void {
    const cache = this.getNode('cache-1');
    if (!cache?.cache || !cache.cache.enabled || !pkt.payload.cacheKey || pkt.payload.bypassCache) return;
    const key = pkt.payload.cacheKey;
    const existing = cache.cache.entries.find((e) => e.key === key);
    if (existing) {
      existing.expiresAt = this.simTimeMs + cache.cache.defaultTtlMs;
      existing.valuePreview = preview;
    } else {
      cache.cache.entries.unshift({
        key,
        valuePreview: preview,
        expiresAt: this.simTimeMs + cache.cache.defaultTtlMs,
        ttlMs: cache.cache.defaultTtlMs,
        hits: 0,
      });
    }
  }

  private replyToClient(fromId: string, pkt: SimPacket, statusCode: number, label: string, kind: PacketKind): void {
    if (!pkt.payload.originClientId) return;
    this.spawnPacket({
      kind,
      label,
      fromId,
      toId: pkt.payload.originClientId,
      durationMs: 520,
      traceId: pkt.traceId,
      payload: { ...pkt.payload, statusCode, resultSummary: label },
    });
  }

  private onClientReceive(client: SpriteNode, pkt: SimPacket): void {
    const latency = Math.max(4, Math.round(this.simTimeMs - pkt.payload.startedAt));
    client.avgLatencyMs = client.avgLatencyMs === 0 ? latency : Math.round(client.avgLatencyMs * 0.75 + latency * 0.25);

    if (pkt.kind === 'rate_limited' || pkt.kind === 'response_err') {
      client.errorsCount++;
      client.errorFlashMs = 320;
      if (pkt.kind === 'response_err') this.stats.errors++;
    } else {
      this.stats.okResponses++;
    }
  }

  private spawnPacket(params: Omit<SimPacket, 'id' | 'progress' | 'createdAt'>): void {
    if (this.packets.length > 65) {
      this.packets.shift();
    }
    this.packets.push({
      ...params,
      id: uid('pkt'),
      progress: 0,
      createdAt: this.simTimeMs,
    });
  }

  private getNode(id: string): SpriteNode | undefined {
    return this.nodes.find((n) => n.id === id);
  }

  private log(
    nodeId: string,
    nodeLabel: string,
    level: TraceEvent['level'],
    message: string,
    latencyMs?: number
  ): void {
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
    if (this.events.length > 120) {
      this.events.pop();
    }
  }
}

export const simulationEngine = new SimulationEngine();
