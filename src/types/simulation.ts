export type NodeKind =
  | 'client'
  | 'gateway'
  | 'cache'
  | 'loadbalancer'
  | 'serverless'
  | 'queue'
  | 'sqlite_primary'
  | 'sqlite_replica';

export type ServerlessState = 'sleeping' | 'cold_start' | 'warm' | 'busy';

export type PacketKind =
  | 'http_read'
  | 'http_write'
  | 'http_async'
  | 'cache_hit'
  | 'rate_limited'
  | 'sql_read'
  | 'sql_write'
  | 'wal_sync'
  | 'queue_msg'
  | 'queue_dlq'
  | 'response_ok'
  | 'response_err';

export interface SpriteNode {
  id: string;
  kind: NodeKind;
  label: string;
  subtitle: string;
  /** Normalized or logical canvas coordinates (0..1200 x 0..720) */
  x: number;
  y: number;
  enabled: boolean;
  /** Visual pulse/activity timer in ms */
  activityFlashMs: number;
  errorFlashMs: number;
  /** Aggregate counters */
  requestsHandled: number;
  errorsCount: number;
  avgLatencyMs: number;
  /** Kind-specific live state */
  gateway?: {
    tokens: number;
    maxTokens: number;
    refillPerSec: number;
    blockedCount: number;
  };
  cache?: {
    enabled: boolean;
    defaultTtlMs: number;
    hits: number;
    misses: number;
    invalidateOnWrite: boolean;
    entries: CacheEntry[];
  };
  loadBalancer?: {
    strategy: 'round_robin' | 'least_busy';
    rrIndex: number;
    routedCounts: Record<string, number>;
  };
  serverless?: {
    state: ServerlessState;
    coldStartMs: number;
    bootRemainingMs: number;
    idleTimeoutMs: number;
    idleRemainingMs: number;
    execRemainingMs: number;
    activeRequests: number;
    coldStartCount: number;
    warmHitCount: number;
    memoryMb: number;
    region: string;
  };
  queue?: {
    maxConcurrency: number;
    processingRateMs: number;
    processTimerMs: number;
    pending: QueueMessage[];
    dlq: QueueMessage[];
    processedCount: number;
    failNextAsPoison: boolean;
  };
  sqlitePrimary?: {
    journalMode: 'WAL' | 'DELETE';
    writeLockMs: number;
    writeLockHolder: string | null;
    writeLockQueue: number;
    contentionCount: number;
    walFrames: WalFrame[];
    checkpointThreshold: number;
    checkpointsDone: number;
    totalReads: number;
    totalWrites: number;
    lastSql: string;
  };
  sqliteReplica?: {
    region: string;
    partitioned: boolean;
    replicationLagMs: number;
    syncedFrameId: number;
    pendingFrames: WalFrame[];
    totalReads: number;
    staleReads: number;
    lastSyncAt: number | null;
  };
}

export interface CacheEntry {
  key: string;
  valuePreview: string;
  expiresAt: number;
  ttlMs: number;
  hits: number;
}

export interface QueueMessage {
  id: string;
  topic: string;
  payload: string;
  sql: string;
  attempts: number;
  maxAttempts: number;
  poison: boolean;
  enqueuedAt: number;
  errorReason?: string;
}

export interface WalFrame {
  frameId: number;
  sql: string;
  table: string;
  createdAt: number;
  checkpointed: boolean;
  replicated: boolean;
}

export interface SimLink {
  id: string;
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
  kind: 'http' | 'cache' | 'compute' | 'queue' | 'sql_write' | 'sql_read' | 'wal';
}

export interface SimPacket {
  id: string;
  kind: PacketKind;
  label: string;
  fromId: string;
  toId: string;
  /** 0..1 progress along link */
  progress: number;
  /** Duration to traverse link in ms */
  durationMs: number;
  createdAt: number;
  traceId: string;
  payload: {
    method?: 'GET' | 'POST' | 'PUT';
    path?: string;
    cacheKey?: string;
    sql?: string;
    table?: string;
    walFrame?: WalFrame;
    queueMsg?: QueueMessage;
    originClientId?: string;
    statusCode?: number;
    resultSummary?: string;
    startedAt: number;
    preferReplica?: boolean;
    bypassCache?: boolean;
    viaExpress?: boolean;
    poison?: boolean;
  };
}

export interface TraceEvent {
  id: string;
  timestamp: number;
  traceId: string;
  nodeId: string;
  nodeLabel: string;
  level: 'info' | 'success' | 'warn' | 'error' | 'sql';
  message: string;
  latencyMs?: number;
}

export interface SqlQueryResult {
  columns: string[];
  rows: (string | number | null | Uint8Array)[][];
  durationMs: number;
  rowCount: number;
  error?: string;
}

export interface TableSnapshot {
  name: string;
  columns: string[];
  rows: (string | number | null)[][];
  count: number;
}

export interface ScenarioPreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  stepsHint: string;
}

export interface SimulationSnapshot {
  running: boolean;
  speed: number;
  simTimeMs: number;
  nodes: SpriteNode[];
  links: SimLink[];
  packets: SimPacket[];
  events: TraceEvent[];
  autoTrafficRps: number;
  readWriteRatio: number; // 0..1 fraction of reads
  useExpressBridge: boolean;
  expressOnline: boolean;
  sqliteReady: boolean;
  activeScenario: string;
  stats: {
    totalRequests: number;
    okResponses: number;
    rateLimited: number;
    errors: number;
    cacheHits: number;
    cacheMisses: number;
    coldStarts: number;
    warmInvocations: number;
    sqlReads: number;
    sqlWrites: number;
    walFramesSynced: number;
  };
}
