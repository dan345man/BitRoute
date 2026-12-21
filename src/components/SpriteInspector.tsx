import React, { useEffect, useState } from 'react';
import type { SimulationSnapshot, SpriteNode, SqlQueryResult } from '../types/simulation';
import { PixelComputerSprite } from '../sprites/pixelSprites';
import { sqliteEngine } from '../engine/sqliteEngine';
import { describeLink, SCENARIO_GUIDES, SPRITE_GUIDES } from '../data/explanations';
import {
  Play,
  Trash2,
  Zap,
  Snowflake,
  Flame,
  RefreshCw,
  Database,
  Wifi,
  WifiOff,
  AlertTriangle,
  Power,
  X,
  Plus,
  Terminal,
  HelpCircle,
  Cable,
  Sparkles,
  ArrowRight,
  BookOpen,
} from 'lucide-react';

interface SpriteInspectorProps {
  node: SpriteNode | null;
  snapshot: SimulationSnapshot;
  lastChangeNote: string | null;
  onReportChange: (explanation: string) => void;
  onSelectNode: (nodeId: string) => void;
  onClose: () => void;
  onToggleEnabled: (nodeId: string) => void;
  onUpdateNode: (nodeId: string, updater: (node: SpriteNode) => void) => void;
  onSendRequest: (opts: {
    type: 'read' | 'write' | 'async';
    poison?: boolean;
    bypassCache?: boolean;
    preferReplica?: boolean;
  }) => void;
  onSendBurst: (count: number, mode?: 'mixed' | 'writes' | 'reads' | 'async') => void;
  onSetAutoRps: (rps: number) => void;
  onSetReadRatio: (ratio: number) => void;
  onSetExpressBridge: (use: boolean) => void;
  onFlushCache: () => void;
  onForceServerlessState: (nodeId: string, state: 'sleeping' | 'warm') => void;
  onAddServerless: () => void;
  onRemoveServerless: (nodeId: string) => void;
  onReplayDlq: () => void;
  onTriggerCheckpoint: () => void;
  onTogglePartition: () => void;
  onRunSql: (target: 'primary' | 'replica', sql: string) => SqlQueryResult;
}

const SQL_PRESETS = [
  { label: 'Orders', sql: 'SELECT id, user_handle, item, amount_cents FROM orders ORDER BY id DESC LIMIT 8;' },
  { label: 'Users', sql: 'SELECT * FROM users ORDER BY id DESC LIMIT 8;' },
  { label: 'Revenue', sql: 'SELECT user_handle, COUNT(*) AS cnt, SUM(amount_cents)/100.0 AS usd FROM orders GROUP BY user_handle;' },
  { label: 'Insert User', sql: "INSERT INTO users (handle, plan, region) VALUES ('pixel_ops', 'pro', 'us-east');" },
  { label: 'Events', sql: 'SELECT id, topic, source, payload FROM events ORDER BY id DESC LIMIT 8;' },
];

export const SpriteInspector: React.FC<SpriteInspectorProps> = ({
  node,
  snapshot,
  lastChangeNote,
  onReportChange,
  onSelectNode,
  onClose,
  onToggleEnabled,
  onUpdateNode,
  onSendRequest,
  onSendBurst,
  onSetAutoRps,
  onSetReadRatio,
  onSetExpressBridge,
  onFlushCache,
  onForceServerlessState,
  onAddServerless,
  onRemoveServerless,
  onReplayDlq,
  onTriggerCheckpoint,
  onTogglePartition,
  onRunSql,
}) => {
  const [sqlInput, setSqlInput] = useState(SQL_PRESETS[0].sql);
  const [sqlResult, setSqlResult] = useState<SqlQueryResult | null>(null);
  const [activeDbTab, setActiveDbTab] = useState<'tables' | 'console'>('tables');
  const [selectedTable, setSelectedTable] = useState<string>('orders');

  useEffect(() => {
    setSqlResult(null);
  }, [node?.id]);

  if (!node) {
    const activeGuide = SCENARIO_GUIDES[snapshot.activeScenario] ?? SCENARIO_GUIDES.sandbox;
    return (
      <aside className="inspector-panel">
        <div className="inspector-header">
          <div className="flex items-center gap-2">
            <BookOpen size={15} />
            <span className="pixel-heading text-xs">SIMULATION GUIDE</span>
          </div>
        </div>
        <div className="inspector-body space-y-3">
          {lastChangeNote && (
            <div className="change-effect-banner">
              <Sparkles size={13} className="flex-shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[10px] uppercase">What Your Last Change Did</div>
                <div>{lastChangeNote}</div>
              </div>
            </div>
          )}

          <div className="inspector-section">
            <div className="section-label">ACTIVE SCENARIO: {activeGuide.title}</div>
            <p className="text-[11px] leading-relaxed mb-1.5">{activeGuide.whatItDemonstrates}</p>
            <p className="text-[10px] opacity-80 mb-2">
              <b>What it changes automatically:</b> {activeGuide.whatChangesAutomatically}
            </p>
            <ul className="scenario-watch-list">
              {activeGuide.whatToWatch.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>

          <div className="inspector-section">
            <div className="section-label">ALL COMPUTER SPRITES (CLICK TO INSPECT)</div>
            <div className="space-y-1.5">
              {snapshot.nodes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onSelectNode(n.id)}
                  className="sprite-directory-btn"
                >
                  <div className="flex items-center justify-between font-bold text-[11px]">
                    <span>{n.label}</span>
                    <ArrowRight size={11} />
                  </div>
                  <div className="text-[10px] opacity-75 text-left leading-snug">
                    {SPRITE_GUIDES[n.kind].summary}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="text-[10px] opacity-70 text-center">
            Tip: Hover or click any wire on the field to see what that connection does.
          </div>
        </div>
      </aside>
    );
  }

  const guide = SPRITE_GUIDES[node.kind];
  const isSqlite = node.kind === 'sqlite_primary' || node.kind === 'sqlite_replica';
  const dbTarget = node.kind === 'sqlite_replica' ? 'replica' : 'primary';
  const tableSnapshots = isSqlite ? sqliteEngine.getTableSnapshots(dbTarget) : [];
  const currentTable = tableSnapshots.find((t) => t.name === selectedTable) ?? tableSnapshots[0];

  const nodeMap = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const connectedLinks = snapshot.links.filter((l) => l.from === node.id || l.to === node.id);

  const handleExecSql = (overrideSql?: string) => {
    const q = overrideSql ?? sqlInput;
    if (overrideSql) setSqlInput(overrideSql);
    const res = onRunSql(dbTarget, q);
    setSqlResult(res);
    onReportChange(
      res.error
        ? `SQL on ${dbTarget.toUpperCase()} failed: ${res.error}`
        : `Executed real SQL on ${dbTarget.toUpperCase()} WASM SQLite (${res.rowCount} row(s), ${res.durationMs}ms). Writes on Primary also emit a WAL frame to Edge Replica.`
    );
  };

  return (
    <aside className="inspector-panel">
      {/* Header */}
      <div className="inspector-header">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="inspector-sprite-thumb">
            <PixelComputerSprite node={node} size={38} />
          </div>
          <div className="min-w-0">
            <div className="pixel-heading text-xs truncate">{node.label}</div>
            <div className="text-[11px] opacity-70 truncate">{node.subtitle}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {node.kind !== 'client' && (
            <button
              type="button"
              onClick={() => {
                const nextOn = !node.enabled;
                onToggleEnabled(node.id);
                onReportChange(
                  nextOn
                    ? `${node.label} is back ONLINE and will accept traffic again.`
                    : `${node.label} is OFFLINE — incoming requests will fail over to other healthy nodes or return HTTP 503.`
                );
              }}
              className={`pixel-btn pixel-btn-xs ${node.enabled ? 'pixel-btn-emerald' : 'pixel-btn-red'}`}
              title="Toggle this computer online or offline to test failure handling"
            >
              <Power size={12} />
              <span>{node.enabled ? 'ON' : 'OFF'}</span>
            </button>
          )}
          <button type="button" onClick={onClose} className="pixel-btn pixel-btn-xs" title="Show Simulation Guide">
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="inspector-body space-y-3">
        {/* Live Change Impact Banner */}
        {lastChangeNote && (
          <div className="change-effect-banner">
            <Sparkles size={13} className="flex-shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-[10px] uppercase">What Your Last Change Did</div>
              <div>{lastChangeNote}</div>
            </div>
          </div>
        )}

        {/* Plain-English Sprite Explanation Card */}
        <div className="explain-card">
          <div className="flex items-center gap-1.5 mb-1">
            <HelpCircle size={12} className="text-sky-600" />
            <span className="pixel-heading text-[10px]">WHAT THIS COMPUTER DOES</span>
          </div>
          <p className="text-[11px] leading-relaxed mb-1.5">{guide.summary}</p>
          <div className="text-[10px] opacity-80 leading-snug">
            <b>Analogy:</b> {guide.analogy}
          </div>
          <div className="text-[10px] opacity-70 mt-1">
            <b>Real world:</b> {guide.realWorldExamples}
          </div>
        </div>

        {/* Common metrics strip */}
        <div className="grid grid-cols-3 gap-2">
          <div className="stat-mini-card">
            <div className="text-[10px] opacity-65">HANDLED</div>
            <div className="font-bold text-sm">{node.requestsHandled}</div>
          </div>
          <div className="stat-mini-card">
            <div className="text-[10px] opacity-65">ERRORS</div>
            <div className="font-bold text-sm text-red-600">{node.errorsCount}</div>
          </div>
          <div className="stat-mini-card">
            <div className="text-[10px] opacity-65">AVG LAT</div>
            <div className="font-bold text-sm">{node.avgLatencyMs}ms</div>
          </div>
        </div>

        {/* 1. CLIENT INSPECTOR */}
        {node.kind === 'client' && (
          <div className="space-y-3">
            <div className="inspector-section">
              <div className="section-label">MANUAL REQUEST TRIGGERS</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  className="pixel-btn pixel-btn-sky pixel-btn-sm"
                  onClick={() => {
                    onSendRequest({ type: 'read' });
                    onReportChange('Sent GET Read: checks Edge Cache first; on miss, routes to Serverless + SQLite Replica and caches the result.');
                  }}
                >
                  GET Read (Cache)
                </button>
                <button
                  className="pixel-btn pixel-btn-teal pixel-btn-sm"
                  onClick={() => {
                    onSendRequest({ type: 'read', bypassCache: true });
                    onReportChange('Sent GET No-Cache: skips Edge Cache completely so it always hits Load Balancer, a Serverless Worker, and SQLite.');
                  }}
                >
                  GET No-Cache
                </button>
                <button
                  className="pixel-btn pixel-btn-amber pixel-btn-sm"
                  onClick={() => {
                    onSendRequest({ type: 'write' });
                    onReportChange('Sent POST SQL Write: bypasses cache, inserts a real row in SQLite Primary, invalidates Edge Cache, and streams a WAL frame to Replica.');
                  }}
                >
                  POST SQL Write
                </button>
                <button
                  className="pixel-btn pixel-btn-violet pixel-btn-sm"
                  onClick={() => {
                    onSendRequest({ type: 'async' });
                    onReportChange('Sent Async Job: enqueues work in Async Queue and replies 202 immediately while the worker writes to SQLite in the background.');
                  }}
                >
                  POST Async Job
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                <button
                  className="pixel-btn pixel-btn-red pixel-btn-sm"
                  onClick={() => {
                    onSendBurst(10, 'mixed');
                    onReportChange('Fired 10x Mixed Burst: stresses API Gateway token bucket (watch for 429 drops), wakes sleeping workers, and tests cache hits.');
                  }}
                >
                  <Zap size={12} /> 10x Mixed Burst
                </button>
                <button
                  className="pixel-btn pixel-btn-amber pixel-btn-sm"
                  onClick={() => {
                    onSendBurst(5, 'writes');
                    onReportChange('Fired 5x Write Storm: sends concurrent INSERTs to SQLite Primary so you can observe write-lock contention & WAL checkpoints.');
                  }}
                >
                  5x Write Storm
                </button>
              </div>
              <div className="control-hint">
                Reads use Cache + Edge Replica; Writes always go to SQLite Primary; Async Jobs go through the FIFO Queue.
              </div>
            </div>

            <div className="inspector-section">
              <div className="section-label">CONTINUOUS LOAD GENERATOR</div>
              <label className="slider-row">
                <span>
                  Auto Traffic: <b>{snapshot.autoTrafficRps.toFixed(1)} req/s</b>
                </span>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  value={snapshot.autoTrafficRps}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onSetAutoRps(v);
                    onReportChange(
                      v === 0
                        ? 'Stopped automatic traffic generator. Only manual triggers will fire.'
                        : `Auto-traffic set to ${v.toFixed(1)} req/s — watch whether API Gateway tokens refill fast enough and whether Serverless workers stay Warm.`
                    );
                  }}
                />
              </label>
              <div className="control-hint">
                Higher req/s keeps Serverless workers warm, drains Gateway tokens faster, and creates more SQLite lock contention.
              </div>

              <label className="slider-row mt-2">
                <span>
                  Read / Write Split: <b>{Math.round(snapshot.readWriteRatio * 100)}% Reads</b>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={snapshot.readWriteRatio}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onSetReadRatio(v);
                    onReportChange(
                      `Traffic mix set to ${Math.round(v * 100)}% Reads / ${Math.round((1 - v) * 100)}% Writes+Jobs. More reads boost Cache Hits; more writes grow WAL frames.`
                    );
                  }}
                />
              </label>
              <div className="control-hint">
                Slide right for read-heavy caching workloads; slide left for write-heavy SQLite Primary + WAL sync workloads.
              </div>
            </div>

            <div className="inspector-section">
              <div className="section-label">EXPRESS.JS BACKEND BRIDGE</div>
              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>
                  Route via Express <code>/api/echo</code>
                </span>
                <input
                  type="checkbox"
                  checked={snapshot.useExpressBridge}
                  disabled={!snapshot.expressOnline}
                  onChange={(e) => {
                    const on = e.target.checked;
                    onSetExpressBridge(on);
                    onReportChange(
                      on
                        ? 'Express Bridge ON: every request now makes a real HTTP POST to Express (:3001 /api/echo) before entering the visual pipeline.'
                        : 'Express Bridge OFF: requests spawn directly inside the browser simulation with zero network delay.'
                    );
                  }}
                />
              </label>
              <div className="control-hint">
                {snapshot.expressOnline
                  ? 'When enabled, your browser performs a real Express HTTP roundtrip before spawning each packet.'
                  : 'Start Express server (`npm run dev`) to enable real HTTP roundtrip bridging.'}
              </div>
            </div>
          </div>
        )}

        {/* 2. API GATEWAY INSPECTOR */}
        {node.gateway && (
          <div className="space-y-3">
            <div className="inspector-section">
              <div className="section-label">LIVE TOKEN BUCKET</div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span>Available Tokens</span>
                <span className="font-bold">
                  {node.gateway.tokens.toFixed(1)} / {node.gateway.maxTokens}
                </span>
              </div>
              <div className="flex gap-1 flex-wrap mb-2">
                {Array.from({ length: Math.min(20, node.gateway.maxTokens) }).map((_, i) => (
                  <div
                    key={i}
                    className={`w-3 h-4 border border-slate-900 ${
                      i < Math.floor(node.gateway!.tokens) ? 'bg-emerald-400' : 'bg-slate-200'
                    }`}
                  />
                ))}
              </div>
              <div className="text-xs text-red-600 font-semibold">Blocked (HTTP 429): {node.gateway.blockedCount}</div>
              <div className="control-hint">
                Every incoming request consumes 1 green token. If 0 tokens remain, the request is rejected immediately with red HTTP 429.
              </div>
            </div>

            <div className="inspector-section space-y-2">
              <div className="section-label">RATE LIMIT TUNING</div>
              <label className="slider-row">
                <span>
                  Bucket Capacity (Burst): <b>{node.gateway.maxTokens}</b>
                </span>
                <input
                  type="range"
                  min={2}
                  max={20}
                  step={1}
                  value={node.gateway.maxTokens}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onUpdateNode(node.id, (n) => {
                      if (n.gateway) {
                        n.gateway.maxTokens = v;
                        n.gateway.tokens = Math.min(n.gateway.tokens, v);
                      }
                    });
                    onReportChange(
                      `Gateway burst cap set to ${v} tokens — at most ${v} back-to-back requests can pass in a single instant spike before 429 kicks in.`
                    );
                  }}
                />
              </label>
              <div className="control-hint">
                Lower this (e.g., 3–5) and fire a Burst to watch the Token Bucket drop excess traffic with 429.
              </div>

              <label className="slider-row">
                <span>
                  Refill Rate: <b>{node.gateway.refillPerSec.toFixed(1)} tok/s</b>
                </span>
                <input
                  type="range"
                  min={0.5}
                  max={10}
                  step={0.5}
                  value={node.gateway.refillPerSec}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onUpdateNode(node.id, (n) => {
                      if (n.gateway) n.gateway.refillPerSec = v;
                    });
                    onReportChange(
                      `Token refill set to ${v.toFixed(1)}/sec — controls the maximum steady request rate your backend accepts over time.`
                    );
                  }}
                />
              </label>
              <div className="control-hint">
                Higher refill recovers from traffic spikes faster; lower refill throttles sustained traffic.
              </div>
            </div>
          </div>
        )}

        {/* 3. EDGE CACHE INSPECTOR */}
        {node.cache && (
          <div className="space-y-3">
            <div className="inspector-section">
              <div className="section-label">CACHE PERFORMANCE</div>
              {(() => {
                const tot = node.cache.hits + node.cache.misses;
                const hitPct = tot === 0 ? 0 : Math.round((node.cache.hits / tot) * 100);
                return (
                  <>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-emerald-700 font-bold">Hits: {node.cache.hits}</span>
                      <span className="text-amber-700 font-bold">Misses: {node.cache.misses}</span>
                      <span className="font-bold">{hitPct}%</span>
                    </div>
                    <div className="w-full h-3 bg-slate-200 border border-slate-900 overflow-hidden">
                      <div className="h-full bg-emerald-500" style={{ width: `${hitPct}%` }} />
                    </div>
                  </>
                );
              })()}

              <div className="flex items-center gap-2 mt-2.5">
                <button
                  className={`pixel-btn pixel-btn-xs flex-1 ${node.cache.enabled ? 'pixel-btn-violet' : ''}`}
                  onClick={() => {
                    const next = !node.cache!.enabled;
                    onUpdateNode(node.id, (n) => {
                      if (n.cache) n.cache.enabled = next;
                    });
                    onReportChange(
                      next
                        ? 'Edge Cache ENABLED: repeated GET reads will return in ~6ms directly from cache without touching Serverless or SQLite.'
                        : 'Edge Cache BYPASSED: every GET read now travels all the way through Load Balancer → Serverless → SQLite.'
                    );
                  }}
                >
                  {node.cache.enabled ? 'Cache Active' : 'Cache Bypassed'}
                </button>
                <button
                  className="pixel-btn pixel-btn-xs pixel-btn-red"
                  onClick={() => {
                    onFlushCache();
                    onReportChange('Flushed all cached keys: the next GET read for every endpoint will be a Cache Miss and refetch from SQLite.');
                  }}
                >
                  <Trash2 size={12} /> Flush
                </button>
              </div>
              <div className="control-hint">
                Bypassing or flushing cache forces reads back to compute + SQLite, increasing latency and load.
              </div>
            </div>

            <div className="inspector-section space-y-2">
              <div className="section-label">TTL & INVALIDATION</div>
              <label className="slider-row">
                <span>
                  Default TTL: <b>{(node.cache.defaultTtlMs / 1000).toFixed(0)}s</b>
                </span>
                <input
                  type="range"
                  min={3000}
                  max={30000}
                  step={1000}
                  value={node.cache.defaultTtlMs}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onUpdateNode(node.id, (n) => {
                      if (n.cache) n.cache.defaultTtlMs = v;
                    });
                    onReportChange(
                      `Cache TTL set to ${(v / 1000).toFixed(0)}s — new cached items stay valid for ${(v / 1000).toFixed(0)}s before auto-evicting.`
                    );
                  }}
                />
              </label>
              <div className="control-hint">
                Longer TTL increases hit rate and lowers DB load, but risks serving older data if writes don&apos;t invalidate cache.
              </div>

              <label className="flex items-center justify-between text-xs cursor-pointer">
                <span>Invalidate on SQLite Write</span>
                <input
                  type="checkbox"
                  checked={node.cache.invalidateOnWrite}
                  onChange={(e) => {
                    const on = e.target.checked;
                    onUpdateNode(node.id, (n) => {
                      if (n.cache) n.cache.invalidateOnWrite = on;
                    });
                    onReportChange(
                      on
                        ? 'Write Invalidation ON: any SQLite Primary write clears stale cache keys so reads always see fresh data.'
                        : 'Write Invalidation OFF: cache keeps serving old responses after writes until TTL expires (demonstrates stale cache!).'
                    );
                  }}
                />
              </label>
              <div className="control-hint">
                Turn this OFF to see why cache invalidation is famous for being one of the hardest problems in backend systems.
              </div>
            </div>

            <div className="inspector-section">
              <div className="section-label">LIVE CACHED KEYS ({node.cache.entries.length})</div>
              {node.cache.entries.length === 0 ? (
                <div className="text-[11px] opacity-60 italic">No cached entries. Fire a GET Read to populate!</div>
              ) : (
                <div className="space-y-1.5">
                  {node.cache.entries.map((entry) => {
                    const rem = Math.max(0, entry.expiresAt - snapshot.simTimeMs);
                    const pct = Math.min(100, (rem / entry.ttlMs) * 100);
                    return (
                      <div key={entry.key} className="p-1.5 border border-slate-900 bg-white/80 text-[11px]">
                        <div className="flex justify-between font-bold">
                          <span>{entry.key}</span>
                          <span>{(rem / 1000).toFixed(1)}s</span>
                        </div>
                        <div className="text-[10px] opacity-70 truncate">
                          {entry.valuePreview} (hits: {entry.hits})
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 mt-1">
                          <div className="h-full bg-violet-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 4. LOAD BALANCER INSPECTOR */}
        {node.loadBalancer && (
          <div className="space-y-3">
            <div className="inspector-section">
              <div className="section-label">BALANCING ALGORITHM</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  className={`pixel-btn pixel-btn-sm ${
                    node.loadBalancer.strategy === 'round_robin' ? 'pixel-btn-teal' : ''
                  }`}
                  onClick={() => {
                    onUpdateNode(node.id, (n) => {
                      if (n.loadBalancer) n.loadBalancer.strategy = 'round_robin';
                    });
                    onReportChange(
                      'Load Balancer set to Round-Robin: cycles evenly through every online Serverless Worker one by one (1 → 2 → 3 → 1).'
                    );
                  }}
                >
                  Round-Robin
                </button>
                <button
                  className={`pixel-btn pixel-btn-sm ${
                    node.loadBalancer.strategy === 'least_busy' ? 'pixel-btn-teal' : ''
                  }`}
                  onClick={() => {
                    onUpdateNode(node.id, (n) => {
                      if (n.loadBalancer) n.loadBalancer.strategy = 'least_busy';
                    });
                    onReportChange(
                      'Load Balancer set to Least-Busy: always picks the online Serverless Worker with the fewest active requests.'
                    );
                  }}
                >
                  Least-Busy
                </button>
              </div>
              <div className="control-hint">
                Round-Robin spreads requests evenly; Least-Busy avoids piling traffic onto a worker that is currently busy.
              </div>
            </div>

            <div className="inspector-section">
              <div className="section-label">SERVERLESS TARGET DISTRIBUTION</div>
              <div className="space-y-1.5">
                {snapshot.nodes
                  .filter((n) => n.kind === 'serverless')
                  .map((fn) => {
                    const cnt = node.loadBalancer!.routedCounts[fn.id] ?? 0;
                    const max = Math.max(1, ...Object.values(node.loadBalancer!.routedCounts));
                    return (
                      <div key={fn.id} className="text-[11px]">
                        <div className="flex justify-between">
                          <span className="font-bold">
                            {fn.label} {!fn.enabled && '(DOWN)'}
                          </span>
                          <span>{cnt} req</span>
                        </div>
                        <div className="w-full h-2 bg-slate-200 border border-slate-900">
                          <div className="h-full bg-teal-500" style={{ width: `${(cnt / max) * 100}%` }} />
                        </div>
                      </div>
                    );
                  })}
              </div>
              <button
                className="pixel-btn pixel-btn-sm pixel-btn-sky w-full mt-2.5"
                onClick={() => {
                  onAddServerless();
                  onReportChange('Scaled out a new Serverless Worker computer! Load Balancer automatically wires it into the pool.');
                }}
              >
                <Plus size={13} /> Scale Out Serverless Worker
              </button>
              <div className="control-hint">
                Adding workers increases parallel capacity (horizontal scaling), though each new worker starts cold.
              </div>
            </div>
          </div>
        )}

        {/* 5. SERVERLESS FUNCTION WORKER INSPECTOR */}
        {node.serverless && (
          <div className="space-y-3">
            <div className="inspector-section">
              <div className="section-label">ISOLATE LIFECYCLE STATE MACHINE</div>
              <div className="grid grid-cols-4 gap-1 text-center text-[10px] font-bold">
                {(['sleeping', 'cold_start', 'warm', 'busy'] as const).map((st) => (
                  <div
                    key={st}
                    className={`py-1.5 border border-slate-900 ${
                      node.serverless!.state === st
                        ? st === 'sleeping'
                          ? 'bg-indigo-700 text-white'
                          : st === 'cold_start'
                          ? 'bg-amber-400 text-slate-950'
                          : st === 'warm'
                          ? 'bg-emerald-500 text-white'
                          : 'bg-sky-500 text-white'
                        : 'bg-slate-100 opacity-50'
                    }`}
                  >
                    {st === 'cold_start' ? 'COLD' : st.toUpperCase()}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5 mt-2.5 text-xs">
                <div className="stat-mini-card">
                  <div className="text-[10px] opacity-65">COLD STARTS</div>
                  <div className="font-bold text-amber-600">{node.serverless.coldStartCount}</div>
                </div>
                <div className="stat-mini-card">
                  <div className="text-[10px] opacity-65">WARM HITS</div>
                  <div className="font-bold text-emerald-600">{node.serverless.warmHitCount}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 mt-2">
                <button
                  className="pixel-btn pixel-btn-xs pixel-btn-amber"
                  onClick={() => {
                    onForceServerlessState(node.id, 'sleeping');
                    onReportChange(
                      `${node.label} forced to SLEEPING (scaled to zero): the next request routed here will pay a ${node.serverless!.coldStartMs}ms Cold Start penalty.`
                    );
                  }}
                >
                  <Snowflake size={12} /> Force Cold
                </button>
                <button
                  className="pixel-btn pixel-btn-xs pixel-btn-emerald"
                  onClick={() => {
                    onForceServerlessState(node.id, 'warm');
                    onReportChange(
                      `${node.label} pre-warmed (like provisioned concurrency): the next request will run instantly without booting.`
                    );
                  }}
                >
                  <Flame size={12} /> Pre-Warm
                </button>
              </div>
              <div className="control-hint">
                Force Cold to reproduce cold-start lag on demand, or Pre-Warm to simulate provisioned concurrency.
              </div>
            </div>

            <div className="inspector-section space-y-2">
              <div className="section-label">CONTAINER PARAMETERS</div>
              <label className="slider-row">
                <span>
                  Cold Start Latency: <b>{node.serverless.coldStartMs}ms</b>
                </span>
                <input
                  type="range"
                  min={300}
                  max={2500}
                  step={50}
                  value={node.serverless.coldStartMs}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onUpdateNode(node.id, (n) => {
                      if (n.serverless) n.serverless.coldStartMs = v;
                    });
                    onReportChange(
                      `Cold start boot time set to ${v}ms — requests hitting this worker while SLEEPING will pause ${v}ms while the runtime boots.`
                    );
                  }}
                />
              </label>
              <div className="control-hint">
                Simulates lightweight edge isolates (~300ms) vs heavier container/JVM runtimes (~2000ms+).
              </div>

              <label className="slider-row">
                <span>
                  Idle Scale-to-Zero: <b>{(node.serverless.idleTimeoutMs / 1000).toFixed(0)}s</b>
                </span>
                <input
                  type="range"
                  min={4000}
                  max={25000}
                  step={1000}
                  value={node.serverless.idleTimeoutMs}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onUpdateNode(node.id, (n) => {
                      if (n.serverless) n.serverless.idleTimeoutMs = v;
                    });
                    onReportChange(
                      `Idle timeout set to ${(v / 1000).toFixed(0)}s — if no requests arrive for ${(v / 1000).toFixed(0)}s, this worker shuts down to SLEEPING.`
                    );
                  }}
                />
              </label>
              <div className="control-hint">
                Shorter timeout saves cloud cost by sleeping quickly, but causes more frequent cold starts.
              </div>

              {snapshot.nodes.filter((n) => n.kind === 'serverless').length > 1 && (
                <button
                  className="pixel-btn pixel-btn-xs pixel-btn-red w-full mt-1"
                  onClick={() => {
                    onRemoveServerless(node.id);
                    onReportChange(`Removed ${node.label} from the pool — Load Balancer now distributes traffic across the remaining workers.`);
                  }}
                >
                  <Trash2 size={12} /> Remove This Worker Sprite
                </button>
              )}
            </div>
          </div>
        )}

        {/* 6. ASYNC MESSAGE QUEUE INSPECTOR */}
        {node.queue && (
          <div className="space-y-3">
            <div className="inspector-section space-y-2">
              <div className="section-label">QUEUE CONTROLS & POISON PILL</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  className="pixel-btn pixel-btn-xs pixel-btn-violet"
                  onClick={() => {
                    onSendRequest({ type: 'async' });
                    onReportChange('Enqueued a healthy background job: client gets 202 immediately, and the queue consumer flushes it to SQLite.');
                  }}
                >
                  + Enqueue Job
                </button>
                <button
                  className="pixel-btn pixel-btn-xs pixel-btn-red"
                  onClick={() => {
                    onSendRequest({ type: 'async', poison: true });
                    onReportChange('Injected a Poison Pill job: it will fail schema validation 3 times, then move to the Dead-Letter Queue (DLQ) so it does not block healthy jobs.');
                  }}
                >
                  <AlertTriangle size={12} /> Poison Pill
                </button>
              </div>
              <div className="control-hint">
                Poison pills simulate corrupt payloads that crash consumers—queues retry them, then quarantine them in the DLQ.
              </div>

              <label className="slider-row">
                <span>
                  Worker Drain Interval: <b>{node.queue.processingRateMs}ms</b>
                </span>
                <input
                  type="range"
                  min={300}
                  max={2500}
                  step={100}
                  value={node.queue.processingRateMs}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onUpdateNode(node.id, (n) => {
                      if (n.queue) n.queue.processingRateMs = v;
                    });
                    onReportChange(
                      `Queue consumer speed set to 1 job every ${v}ms — slower speeds build up queue backlog (backpressure) while protecting SQLite.`
                    );
                  }}
                />
              </label>
              <div className="control-hint">
                Slow this down and enqueue multiple jobs to watch the FIFO buffer smooth out traffic spikes.
              </div>
            </div>

            <div className="inspector-section">
              <div className="section-label">FIFO PENDING ({node.queue.pending.length})</div>
              {node.queue.pending.length === 0 ? (
                <div className="text-[11px] opacity-60 italic">Queue empty — consumer idle.</div>
              ) : (
                <div className="space-y-1 max-h-28 overflow-auto">
                  {node.queue.pending.map((m) => (
                    <div key={m.id} className="p-1.5 border border-slate-900 bg-amber-50 text-[11px]">
                      <div className="flex justify-between font-bold">
                        <span>{m.topic}</span>
                        <span>
                          try {m.attempts}/{m.maxAttempts} {m.poison ? '☠' : ''}
                        </span>
                      </div>
                      <div className="text-[10px] opacity-70 truncate">{m.payload}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="inspector-section">
              <div className="flex items-center justify-between mb-1.5">
                <div className="section-label mb-0 text-red-700">DEAD-LETTER QUEUE ({node.queue.dlq.length})</div>
                {node.queue.dlq.length > 0 && (
                  <button
                    className="pixel-btn pixel-btn-xs pixel-btn-emerald"
                    onClick={() => {
                      onReplayDlq();
                      onReportChange('Fixed & replayed DLQ messages back into the main FIFO queue — watch them succeed and write to SQLite Primary!');
                    }}
                  >
                    <RefreshCw size={11} /> Fix & Replay
                  </button>
                )}
              </div>
              {node.queue.dlq.length === 0 ? (
                <div className="text-[11px] opacity-60 italic">No failed messages in DLQ.</div>
              ) : (
                <div className="space-y-1 max-h-32 overflow-auto">
                  {node.queue.dlq.map((m) => (
                    <div key={m.id} className="p-1.5 border border-red-800 bg-red-50 text-[11px]">
                      <div className="font-bold text-red-800">
                        {m.id} · {m.topic}
                      </div>
                      <div className="text-[10px] text-red-700">{m.errorReason}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 7. SQLITE PRIMARY SPECIFIC CONTROLS */}
        {node.sqlitePrimary && (
          <div className="inspector-section">
            <div className="section-label">SQLITE ENGINE & WAL JOURNAL</div>
            <div className="grid grid-cols-2 gap-1.5 mb-1.5">
              <button
                className={`pixel-btn pixel-btn-xs ${node.sqlitePrimary.journalMode === 'WAL' ? 'pixel-btn-sky' : ''}`}
                onClick={() => {
                  onUpdateNode(node.id, (n) => {
                    if (n.sqlitePrimary) n.sqlitePrimary.journalMode = 'WAL';
                  });
                  onReportChange(
                    'Switched SQLite to WAL (Write-Ahead Log) mode: writes append fast (~280ms lock), accumulate WAL frames, and allow concurrent reads.'
                  );
                }}
              >
                WAL Mode (Fast)
              </button>
              <button
                className={`pixel-btn pixel-btn-xs ${node.sqlitePrimary.journalMode === 'DELETE' ? 'pixel-btn-amber' : ''}`}
                onClick={() => {
                  onUpdateNode(node.id, (n) => {
                    if (n.sqlitePrimary) n.sqlitePrimary.journalMode = 'DELETE';
                  });
                  onReportChange(
                    'Switched SQLite to DELETE (Rollback Journal) mode: write locks hold ~2x longer (~620ms), increasing SQLITE_BUSY contention during bursts.'
                  );
                }}
              >
                Rollback Journal
              </button>
            </div>
            <div className="control-hint mb-2">
              WAL appends writes to a log file first (fast, great for serverless); Rollback locks the DB file longer per write.
            </div>

            <div className="flex items-center justify-between text-[11px] mb-1.5">
              <span>
                Lock Contention: <b className="text-amber-700">{node.sqlitePrimary.contentionCount}</b>
              </span>
              <span>
                Checkpoints: <b>{node.sqlitePrimary.checkpointsDone}</b>
              </span>
            </div>

            {/* WAL Frame Visualizer Strip */}
            <div className="text-[10px] font-bold opacity-75 mb-1">
              WAL FRAMES ({node.sqlitePrimary.walFrames.filter((f) => !f.checkpointed).length} uncheckpointed)
            </div>
            <div className="flex gap-1 flex-wrap mb-2">
              {node.sqlitePrimary.walFrames.slice(0, 12).map((f) => (
                <span
                  key={f.frameId}
                  title={f.sql}
                  className={`px-1.5 py-0.5 text-[10px] font-bold border border-slate-900 ${
                    f.checkpointed ? 'bg-slate-200 text-slate-600' : 'bg-amber-300 text-slate-950'
                  }`}
                >
                  #{f.frameId}
                </span>
              ))}
              {node.sqlitePrimary.walFrames.length === 0 && (
                <span className="text-[11px] opacity-60 italic">No WAL frames yet — fire a POST Write!</span>
              )}
            </div>

            <button
              className="pixel-btn pixel-btn-xs pixel-btn-sky w-full"
              onClick={() => {
                onTriggerCheckpoint();
                onReportChange(
                  'Ran PRAGMA wal_checkpoint(TRUNCATE): merged all yellow pending WAL frames into the main SQLite database pages and logged an event row.'
                );
              }}
            >
              <Database size={12} /> Run PRAGMA wal_checkpoint(TRUNCATE)
            </button>
            <div className="control-hint">
              Checkpointing folds pending WAL frames back into the main .db file so the WAL log does not grow forever.
            </div>
          </div>
        )}

        {/* 8. SQLITE EDGE REPLICA SPECIFIC CONTROLS */}
        {node.sqliteReplica && (
          <div className="inspector-section">
            <div className="section-label">EDGE REPLICATION & NETWORK PARTITION</div>
            <button
              className={`pixel-btn pixel-btn-sm w-full mb-1.5 ${
                node.sqliteReplica.partitioned ? 'pixel-btn-emerald' : 'pixel-btn-red'
              }`}
              onClick={() => {
                const wasPartitioned = node.sqliteReplica!.partitioned;
                const pendingCount = node.sqliteReplica!.pendingFrames.length;
                onTogglePartition();
                onReportChange(
                  wasPartitioned
                    ? `Healed Network Partition! Streaming ${pendingCount} buffered WAL frame(s) from Primary to bring Edge Replica back in sync.`
                    : 'Network Partition ENABLED! Primary still accepts writes, but WAL sync is paused—queries to this Replica will now return stale data.'
                );
              }}
            >
              {node.sqliteReplica.partitioned ? (
                <>
                  <Wifi size={13} /> Heal Partition & Sync ({node.sqliteReplica.pendingFrames.length} WAL)
                </>
              ) : (
                <>
                  <WifiOff size={13} /> Simulate Network Partition
                </>
              )}
            </button>
            <div className="control-hint mb-2">
              Partitioning cuts the WAL sync wire so you can observe real eventual consistency & stale reads between the two SQLite DBs.
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-center text-[11px] mb-2">
              <div className="stat-mini-card">
                <div className="text-[9px] opacity-65">SYNCED</div>
                <div className="font-bold">#{node.sqliteReplica.syncedFrameId}</div>
              </div>
              <div className="stat-mini-card">
                <div className="text-[9px] opacity-65">BEHIND</div>
                <div className="font-bold text-red-600">{node.sqliteReplica.pendingFrames.length}</div>
              </div>
              <div className="stat-mini-card">
                <div className="text-[9px] opacity-65">STALE READS</div>
                <div className="font-bold text-amber-600">{node.sqliteReplica.staleReads}</div>
              </div>
            </div>

            <label className="slider-row">
              <span>
                Replication Lag: <b>{node.sqliteReplica.replicationLagMs}ms</b>
              </span>
              <input
                type="range"
                min={250}
                max={2500}
                step={100}
                value={node.sqliteReplica.replicationLagMs}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateNode(node.id, (n) => {
                    if (n.sqliteReplica) n.sqliteReplica.replicationLagMs = v;
                  });
                  onReportChange(
                    `WAL replication lag set to ${v}ms — WAL frames now take ${v}ms to travel from Primary to this Edge Replica.`
                  );
                }}
              />
            </label>
            <div className="control-hint">
              Simulates cross-region network distance (e.g., US-East Primary syncing WAL frames to an Asia-Pacific Edge Replica).
            </div>
          </div>
        )}

        {/* SHARED REAL WASM SQLITE LIVE TABLE VIEWER + SQL CONSOLE */}
        {isSqlite && (
          <div className="inspector-section">
            <div className="flex items-center justify-between mb-2">
              <div className="section-label mb-0 flex items-center gap-1">
                <Terminal size={12} /> REAL WASM SQLITE ({dbTarget.toUpperCase()})
              </div>
              <div className="flex gap-1">
                <button
                  className={`pixel-btn pixel-btn-xs ${activeDbTab === 'tables' ? 'pixel-btn-sky' : ''}`}
                  onClick={() => setActiveDbTab('tables')}
                >
                  Tables
                </button>
                <button
                  className={`pixel-btn pixel-btn-xs ${activeDbTab === 'console' ? 'pixel-btn-sky' : ''}`}
                  onClick={() => setActiveDbTab('console')}
                >
                  SQL Console
                </button>
              </div>
            </div>

            {activeDbTab === 'tables' ? (
              <div>
                <div className="flex gap-1 mb-2 flex-wrap">
                  {tableSnapshots.map((t) => (
                    <button
                      key={t.name}
                      onClick={() => setSelectedTable(t.name)}
                      className={`px-2 py-0.5 text-[11px] font-bold border border-slate-900 ${
                        currentTable?.name === t.name ? 'bg-slate-900 text-white' : 'bg-white'
                      }`}
                    >
                      {t.name} ({t.count})
                    </button>
                  ))}
                </div>
                {currentTable ? (
                  <div className="sql-table-wrap">
                    <table className="sql-table">
                      <thead>
                        <tr>
                          {currentTable.columns.map((c) => (
                            <th key={c}>{c}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {currentTable.rows.map((r, ri) => (
                          <tr key={ri}>
                            {r.map((cell, ci) => (
                              <td key={ci}>{cell === null ? 'NULL' : String(cell)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-xs opacity-60">Initializing SQLite WASM...</div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex gap-1 flex-wrap">
                  {SQL_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => handleExecSql(p.sql)}
                      className="px-1.5 py-0.5 text-[10px] font-semibold border border-slate-900 bg-slate-100 hover:bg-amber-200"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <textarea
                  value={sqlInput}
                  onChange={(e) => setSqlInput(e.target.value)}
                  rows={3}
                  className="sql-textarea"
                  spellCheck={false}
                />
                <button className="pixel-btn pixel-btn-xs pixel-btn-emerald w-full" onClick={() => handleExecSql()}>
                  <Play size={12} /> Execute Real SQL on {dbTarget.toUpperCase()}
                </button>

                {sqlResult && (
                  <div className="mt-2">
                    {sqlResult.error ? (
                      <div className="p-2 border border-red-800 bg-red-50 text-red-800 text-[11px] font-mono">
                        {sqlResult.error}
                      </div>
                    ) : (
                      <>
                        <div className="text-[10px] opacity-70 mb-1">
                          Returned {sqlResult.rowCount} row(s) in {sqlResult.durationMs}ms
                        </div>
                        <div className="sql-table-wrap">
                          <table className="sql-table">
                            <thead>
                              <tr>
                                {sqlResult.columns.map((c) => (
                                  <th key={c}>{c}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {sqlResult.rows.slice(0, 10).map((r, ri) => (
                                <tr key={ri}>
                                  {r.map((cell, ci) => (
                                    <td key={ci}>{cell === null ? 'NULL' : String(cell)}</td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* CONNECTIONS EXPLAINER FOR THIS SPRITE */}
        <div className="inspector-section">
          <div className="section-label flex items-center gap-1">
            <Cable size={12} /> CONNECTIONS ({connectedLinks.length} WIRES)
          </div>
          <div className="space-y-1.5">
            {connectedLinks.map((link) => {
              const isOutgoing = link.from === node.id;
              const otherId = isOutgoing ? link.to : link.from;
              const otherNode = nodeMap.get(otherId);
              const fromLabel = nodeMap.get(link.from)?.label ?? link.from;
              const toLabel = nodeMap.get(link.to)?.label ?? link.to;
              const info = describeLink(link, fromLabel, toLabel);
              return (
                <div key={link.id} className="conn-item">
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <span className={`conn-dir ${isOutgoing ? 'conn-out' : 'conn-in'}`}>
                      {isOutgoing ? 'OUT →' : '← IN'} {otherNode?.label ?? otherId}
                    </span>
                    {otherNode && (
                      <button
                        type="button"
                        onClick={() => onSelectNode(otherNode.id)}
                        className="conn-jump-btn"
                        title={`Inspect ${otherNode.label}`}
                      >
                        Inspect
                      </button>
                    )}
                  </div>
                  <div className="text-[10px] opacity-80 leading-snug">{info.plainEnglish}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
