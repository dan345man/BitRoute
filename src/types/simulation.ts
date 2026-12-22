export type NodeKind =
  | 'client'
  | 'cron'
  | 'gateway'
  | 'auth'
  | 'cache'
  | 'router'
  | 'loadbalancer'
  | 'breaker'
  | 'serverless'
  | 'server'
  | 'queue'
  | 'dlq'
  | 'sqlite_primary'
  | 'sqlite_replica'
  | 'blob';

export type AppMode = 'v1_scenarios' | 'v2_builder';

export type ServerlessState = 'sleeping' | 'cold_start' | 'warm' | 'busy';
export type BreakerState = 'closed' | 'open' | 'half_open';

export type PacketKind =
  | 'http_read'
  | 'http_write'
  | 'http_async'
  | 'http_blob'
  | 'cache_hit'
  | 'rate_limited'
  | 'auth_denied'
  | 'sql_read'
  | 'sql_write'
  | 'wal_sync'
  | 'queue_msg'
  | 'queue_dlq'
  | 'response_ok'
  | 'response_err';

export type IncidentCode =
  | 'SQLITE_READONLY'
  | 'DIRECT_DB_EXPOSURE'
  | 'UNAUTHORIZED_ACCESS'
  | 'LOOP_DETECTED'
  | 'PROTOCOL_MISMATCH'
  | 'QUEUE_OVERFLOW'
  | 'SERVER_OOM'
  | 'UNSYNCED_REPLICA'
  | 'DEAD_END_ROUTE'
  | 'CIRCUIT_OPEN'
  | 'SQLITE_BUSY';

export interface IncidentRecord {
  id: string;
  code: IncidentCode;
  severity: 'warn' | 'crash';
  nodeId: string;
  nodeLabel: string;
  title: string;
  why: string;
  howToFix: string;
  count: number;
  lastSeenMs: number;
}

export interface SpriteNode {
  id: string;
  kind: NodeKind;
  label: string;
  subtitle: string;
  /** Logical canvas coordinates (0..1200 x 0..700) */
  x: number;
  y: number;
  enabled: boolean;
  activityFlashMs: number;
  errorFlashMs: number;
  crashText?: string;
  requestsHandled: number;
  errorsCount: number;
  avgLatencyMs: number;
  /** Cost tracking */
  fixedMonthlyUsd: number;
  usageUnits: number;
  /** Kind-specific live state */
  client?: {
    unauthRate: number; // 0..1 fraction of requests missing valid JWT
    blobRate: number; // 0..0.5 fraction of requests that are file uploads
  };
  cron?: {
    intervalMs: number;
    timerMs: number;
    jobKind: 'write' | 'async' | 'read';
    runsCount: number;
  };
  gateway?: {
    tokens: number;
    maxTokens: number;
    refillPerSec: number;
    blockedCount: number;
  };
  auth?: {
    requireJwt: boolean;
    tokenTtlSec: number;
    rejectedCount: number;
    verifiedCount: number;
  };
  cache?: {
    enabled: boolean;
    defaultTtlMs: number;
    maxEntries: number;
    hits: number;
    misses: number;
    invalidateOnWrite: boolean;
    entries: CacheEntry[];
  };
  router?: {
    mode: 'smart_method' | 'broadcast';
    routedReads: number;
    routedWrites: number;
    routedAsync: number;
  };
  loadBalancer?: {
    strategy: 'round_robin' | 'least_busy';
    rrIndex: number;
    routedCounts: Record<string, number>;
  };
  breaker?: {
    state: BreakerState;
    failureThreshold: number;
    recentFailures: number;
    cooldownMs: number;
    cooldownRemainingMs: number;
    maxRetries: number;
    trippedCount: number;
  };
  serverless?: {
    state: ServerlessState;
    coldStartMs: number;
    bootRemainingMs: number;
    idleTimeoutMs: number;
    idleRemainingMs: number;
    execRemainingMs: number;
    activeRequests: number;
    maxConcurrency: number;
    coldStartCount: number;
    warmHitCount: number;
    memoryMb: number;
    region: string;
  };
  server?: {
    maxConcurrency: number;
    activeRequests: number;
    cpuPct: number;
    crashedMs: number;
    crashCount: number;
    execMs: number;
    instanceSize: 'small' | 'medium' | 'large';
  };
  queue?: {
    maxCapacity: number;
    processingRateMs: number;
    processTimerMs: number;
    pending: QueueMessage[];
    dlq: QueueMessage[];
    processedCount: number;
    droppedCount: number;
    failNextAsPoison: boolean;
  };
  dlq?: {
    messages: QueueMessage[];
    replayedCount: number;
  };
  sqlitePrimary?: {
    journalMode: 'WAL' | 'DELETE';
    writeLockMs: number;
    writeLockHolder: string | null;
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
    readonlyCrashes: number;
    lastSyncAt: number | null;
  };
  blob?: {
    storedFiles: number;
    totalMb: number;
    latencyMs: number;
    maxMb: number;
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

export type LinkKind =
  | 'http'
  | 'cache'
  | 'compute'
  | 'queue'
  | 'dlq'
  | 'sql_write'
  | 'sql_read'
  | 'wal'
  | 'custom';

export interface SimLink {
  id: string;
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
  kind: LinkKind;
}

export interface SimPacket {
  id: string;
  kind: PacketKind;
  label: string;
  fromId: string;
  toId: string;
  progress: number;
  durationMs: number;
  createdAt: number;
  traceId: string;
  hops: number;
  visitedIds: string[];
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
    hasValidJwt?: boolean;
    authVerified?: boolean;
    passedCompute?: boolean;
    fileSizeMb?: number;
    retried?: boolean;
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

export interface CostBreakdownItem {
  nodeId: string;
  label: string;
  kind: NodeKind;
  fixedUsd: number;
  usageUsd: number;
  totalUsd: number;
  note: string;
}

export interface CloudCostSummary {
  fixedMonthlyUsd: number;
  usageMonthlyUsd: number;
  totalMonthlyUsd: number;
  items: CostBreakdownItem[];
}

export interface SimulationSnapshot {
  mode: AppMode;
  running: boolean;
  speed: number;
  simTimeMs: number;
  nodes: SpriteNode[];
  links: SimLink[];
  packets: SimPacket[];
  events: TraceEvent[];
  incidents: IncidentRecord[];
  cloudCost: CloudCostSummary;
  autoTrafficRps: number;
  readWriteRatio: number;
  useExpressBridge: boolean;
  expressOnline: boolean;
  sqliteReady: boolean;
  activeScenario: string;
  stats: {
    totalRequests: number;
    okResponses: number;
    rateLimited: number;
    authDenied: number;
    errors: number;
    crashes: number;
    cacheHits: number;
    cacheMisses: number;
    coldStarts: number;
    warmInvocations: number;
    sqlReads: number;
    sqlWrites: number;
    walFramesSynced: number;
  };
}
