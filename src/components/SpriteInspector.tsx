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
  Scissors,
  Clock,
  ShieldCheck,
  HardDrive,
} from 'lucide-react';

interface SpriteInspectorProps {
  node: SpriteNode | null;
  snapshot: SimulationSnapshot;
  lastChangeNote: string | null;
  onReportChange: (explanation: string) => void;
  onSelectNode: (nodeId: string) => void;
  onClose: () => void;
  onToggleEnabled: (nodeId: string) => void;
  onRemoveNode: (nodeId: string) => void;
  onRemoveLink: (linkId: string) => void;
  onUpdateNode: (nodeId: string, updater: (node: SpriteNode) => void) => void;
  onSendRequest: (opts: {
    type: 'read' | 'write' | 'async' | 'blob';
    fromNodeId?: string;
    poison?: boolean;
    bypassCache?: boolean;
    preferReplica?: boolean;
    unauthenticated?: boolean;
  }) => void;
  onSendBurst: (count: number, mode?: 'mixed' | 'writes' | 'reads' | 'async') => void;
  onSetAutoRps: (rps: number) => void;
  onSetReadRatio: (ratio: number) => void;
  onSetExpressBridge: (use: boolean) => void;
  onFlushCache: (nodeId?: string) => void;
  onForceServerlessState: (nodeId: string, state: 'sleeping' | 'warm') => void;
  onAddServerless: () => void;
  onReplayDlq: (nodeId?: string) => void;
  onTriggerCheckpoint: (nodeId?: string) => void;
  onTogglePartition: (nodeId?: string) => void;
  onTriggerCron: (cronId: string) => void;
  onRunSql: (nodeId: string, sql: string) => SqlQueryResult;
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
  onRemoveNode,
  onRemoveLink,
  onUpdateNode,
  onSendRequest,
  onSendBurst,
  onSetAutoRps,
  onSetReadRatio,
  onSetExpressBridge,
  onFlushCache,
  onForceServerlessState,
  onAddServerless,
  onReplayDlq,
  onTriggerCheckpoint,
  onTogglePartition,
  onTriggerCron,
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
            <div className="section-label">ACTIVE MODE: {activeGuide.title}</div>
            <p className="text-[11px] leading-relaxed mb-1.5">{activeGuide.whatItDemonstrates}</p>
            <ul className="scenario-watch-list">
              {activeGuide.whatToWatch.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>

          <div className="inspector-section">
            <div className="section-label">ON THE FIELD ({snapshot.nodes.length} PARTS)</div>
            <div className="space-y-1.5">
              {snapshot.nodes.map((n) => (
                <button key={n.id} type="button" onClick={() => onSelectNode(n.id)} className="sprite-directory-btn">
                  <div className="flex items-center justify-between font-bold text-[11px]">
                    <span>{n.label}</span>
                    <ArrowRight size={11} />
                  </div>
                  <div className="text-[10px] opacity-75 text-left leading-snug">{SPRITE_GUIDES[n.kind].shortDesc}</div>
                </button>
              ))}
              {snapshot.nodes.length === 0 && (
                <div className="text-[11px] opacity-65 italic">Field is empty! Drag parts from the left Toolbox.</div>
              )}
            </div>
          </div>
        </div>
      </aside>
    );
  }

  const guide = SPRITE_GUIDES[node.kind];
  const isSqlite = node.kind === 'sqlite_primary' || node.kind === 'sqlite_replica';
  const dbTarget = node.kind === 'sqlite_replica' ? 'replica' : 'primary';
  const tableSnapshots = isSqlite ? sqliteEngine.getTableSnapshots(node.id) : [];
  const currentTable = tableSnapshots.find((t) => t.name === selectedTable) ?? tableSnapshots[0];

  const nodeMap = new Map(snapshot.nodes.map((n) => [n.id, n]));
  const connectedLinks = snapshot.links.filter((l) => l.from === node.id || l.to === node.id);

  const handleExecSql = (overrideSql?: string) => {
    const q = overrideSql ?? sqlInput;
    if (overrideSql) setSqlInput(overrideSql);
    const res = onRunSql(node.id, q);
    setSqlResult(res);
    onReportChange(
      res.error
        ? `SQL on ${node.label} failed: ${res.error}`
        : `Executed real SQL on ${node.label}'s isolated WASM SQLite DB (${res.rowCount} row(s), ${res.durationMs}ms).`
    );
  };

  return (
    <aside className="inspector-panel">
      {/* Header */}
      <div className="inspector-header">
        <div className="flex items-center gap-2 min-w-0">
          <div className="inspector-sprite-thumb">
            <PixelComputerSprite node={node} size={36} />
          </div>
          <div className="min-w-0">
            <div className="pixel-heading text-xs truncate">{node.label}</div>
            <div className="text-[10.5px] opacity-70 truncate">{guide.baseCostNote}</div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              const nextOn = !node.enabled;
              onToggleEnabled(node.id);
              onReportChange(
                nextOn
                  ? `${node.label} is back ONLINE.`
                  : `${node.label} is OFFLINE — traffic fails over or returns 503.`
              );
            }}
            className={`pixel-btn pixel-btn-xs ${node.enabled ? 'pixel-btn-emerald' : 'pixel-btn-red'}`}
            title="Toggle online/offline"
          >
            <Power size={11} />
            <span>{node.enabled ? 'ON' : 'OFF'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onRemoveNode(node.id);
              onReportChange(`Deleted ${node.label} and its wires from the field.`);
            }}
            className="pixel-btn pixel-btn-xs pixel-btn-red"
            title="Delete this computer from the field"
          >
            <Trash2 size={11} />
          </button>
          <button type="button" onClick={onClose} className="pixel-btn pixel-btn-xs" title="Close Inspector" aria-label="Close Inspector">
            <X size={12} />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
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

        {/* Plain-English Sprite Explanation */}
        <div className="explain-card">
          <div className="flex items-center gap-1.5 mb-1">
            <HelpCircle size={12} className="text-sky-600" />
            <span className="pixel-heading text-[10px]">WHAT THIS PART DOES</span>
          </div>
          <p className="text-[11px] leading-relaxed mb-1">{guide.summary}</p>
          <div className="text-[10px] opacity-80 leading-snug">
            <b>Analogy:</b> {guide.analogy}
          </div>
          <div className="text-[10px] opacity-70 mt-0.5">
            <b>Real world:</b> {guide.realWorldExamples}
          </div>
        </div>

        {/* Metrics Strip */}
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

        {/* 1. CLIENT */}
        {node.kind === 'client' && (
          <div className="space-y-3">
            <div className="inspector-section">
              <div className="section-label">SEND REQUESTS FROM THIS DEVICE</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  className="pixel-btn pixel-btn-sky pixel-btn-xs"
                  onClick={() => {
                    onSendRequest({ type: 'read', fromNodeId: node.id });
                    onReportChange('Sent a Read (GET) request along your wired pipeline.');
                  }}
                >
                  Read Data (GET)
                </button>
                <button
                  className="pixel-btn pixel-btn-amber pixel-btn-xs"
                  onClick={() => {
                    onSendRequest({ type: 'write', fromNodeId: node.id });
                    onReportChange('Sent a Save (POST) request to write a real row into your database.');
                  }}
                >
                  Save Data (POST)
                </button>
                <button
                  className="pixel-btn pixel-btn-violet pixel-btn-xs"
                  onClick={() => {
                    onSendRequest({ type: 'async', fromNodeId: node.id });
                    onReportChange('Sent a Background Job (Async task) along your pipeline.');
                  }}
                >
                  Background Job
                </button>
                <button
                  className="pixel-btn pixel-btn-emerald pixel-btn-xs"
                  onClick={() => {
                    onSendRequest({ type: 'blob', fromNodeId: node.id });
                    onReportChange('Sent a File Upload — route to File Storage to keep your database clean!');
                  }}
                >
                  Upload File
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                <button
                  className="pixel-btn pixel-btn-red pixel-btn-xs"
                  onClick={() => {
                    onSendRequest({ type: 'write', fromNodeId: node.id, unauthenticated: true });
                    onReportChange('Sent an Unverified Save (Intruder): Login Check blocks with 401; without it, they breach your database!');
                  }}
                >
                  Intruder Save (No Login)
                </button>
                <button
                  className="pixel-btn pixel-btn-red pixel-btn-xs"
                  onClick={() => {
                    onSendBurst(10, 'mixed');
                    onReportChange('Sent a 10x Traffic Spike to stress-test your wired backend!');
                  }}
                >
                  <Zap size={11} /> 10x Traffic Spike
                </button>
              </div>
            </div>

            <div className="inspector-section space-y-2">
              <div className="section-label">
                TRAFFIC GENERATOR SETTINGS{' '}
                {snapshot.challengeState?.status === 'running' && (
                  <span className="text-amber-600">(LOCKED BY WAVE)</span>
                )}
              </div>
              <label className="slider-row">
                <span>Auto Traffic: <b>{snapshot.autoTrafficRps.toFixed(1)} req/s</b></span>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  disabled={snapshot.challengeState?.status === 'running'}
                  value={snapshot.autoTrafficRps}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onSetAutoRps(v);
                    onReportChange(v === 0 ? 'Stopped continuous auto-traffic.' : `Continuous load set to ${v.toFixed(1)} req/s.`);
                  }}
                />
              </label>
              <label className="slider-row">
                <span>Read / Write Split: <b>{Math.round(snapshot.readWriteRatio * 100)}% Reads</b></span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  disabled={snapshot.challengeState?.status === 'running'}
                  value={snapshot.readWriteRatio}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    onSetReadRatio(v);
                    onReportChange(`Traffic split set to ${Math.round(v * 100)}% Reads.`);
                  }}
                />
              </label>
              {node.client && (
                <label className="slider-row">
                  <span>Intruder (No-Login) %: <b>{Math.round(node.client.unauthRate * 100)}%</b></span>
                  <input
                    type="range"
                    min={0}
                    max={0.8}
                    step={0.1}
                    disabled={snapshot.challengeState?.status === 'running'}
                    value={node.client.unauthRate}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      onUpdateNode(node.id, (n) => {
                        if (n.client) n.client.unauthRate = v;
                      });
                      onReportChange(
                        `${Math.round(v * 100)}% of traffic now arrives with NO login — wire a Login Check to block intruders with 401!`
                      );
                    }}
                  />
                </label>
              )}
              <div className="control-hint">
                Turn up Unauthenticated % to test whether your pipeline stops unauthorized DB writes.
              </div>
              <label className="flex items-center justify-between text-xs cursor-pointer pt-1">
                <span>Express HTTP Bridge (<code>/api/echo</code>)</span>
                <input
                  type="checkbox"
                  checked={snapshot.useExpressBridge}
                  disabled={!snapshot.expressOnline}
                  onChange={(e) => {
                    onSetExpressBridge(e.target.checked);
                    onReportChange(
                      e.target.checked
                        ? 'Express Bridge ON: requests make a real Express HTTP roundtrip first.'
                        : 'Express Bridge OFF: instant in-browser packet generation.'
                    );
                  }}
                />
              </label>
            </div>
          </div>
        )}

        {/* 2. CRON SCHEDULER */}
        {node.cron && (
          <div className="inspector-section space-y-2">
            <div className="section-label">CRON SCHEDULE</div>
            <label className="slider-row">
              <span>Run Every: <b>{(node.cron.intervalMs / 1000).toFixed(1)}s</b></span>
              <input
                type="range"
                min={1500}
                max={12000}
                step={500}
                value={node.cron.intervalMs}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateNode(node.id, (n) => {
                    if (n.cron) n.cron.intervalMs = v;
                    n.subtitle = `Every ${(v / 1000).toFixed(1)}s · Job`;
                  });
                  onReportChange(`Cron Scheduler now fires automatically every ${(v / 1000).toFixed(1)} seconds.`);
                }}
              />
            </label>
            <div className="grid grid-cols-3 gap-1">
              {(['async', 'write', 'read'] as const).map((jk) => (
                <button
                  key={jk}
                  className={`pixel-btn pixel-btn-xs ${node.cron!.jobKind === jk ? 'pixel-btn-amber' : ''}`}
                  onClick={() => {
                    onUpdateNode(node.id, (n) => {
                      if (n.cron) n.cron.jobKind = jk;
                    });
                    onReportChange(`Cron job type changed to ${jk.toUpperCase()}.`);
                  }}
                >
                  {jk.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              className="pixel-btn pixel-btn-xs pixel-btn-sky w-full"
              onClick={() => {
                onTriggerCron(node.id);
                onReportChange('Manually fired a Cron job down the wired OUT connection.');
              }}
            >
              <Clock size={12} /> Trigger Cron Now
            </button>
            <div className="control-hint">
              Wire Cron OUT → Message Queue or Serverless Worker to run periodic background tasks automatically.
            </div>
          </div>
        )}

        {/* 3. API GATEWAY */}
        {node.gateway && (
          <div className="space-y-3">
            <div className="inspector-section">
              <div className="section-label">LIVE TOKEN BUCKET</div>
              <div className="flex justify-between text-xs mb-1">
                <span>Tokens</span>
                <b>{node.gateway.tokens.toFixed(1)} / {node.gateway.maxTokens}</b>
              </div>
              <div className="flex gap-1 flex-wrap mb-1.5">
                {Array.from({ length: Math.min(20, node.gateway.maxTokens) }).map((_, i) => (
                  <div
                    key={i}
                    className={`w-3 h-4 border border-slate-900 ${
                      i < Math.floor(node.gateway!.tokens) ? 'bg-emerald-400' : 'bg-slate-200'
                    }`}
                  />
                ))}
              </div>
              <div className="text-xs text-red-600 font-semibold">Blocked (429): {node.gateway.blockedCount}</div>
            </div>

            <div className="inspector-section space-y-2">
              <div className="section-label">RATE LIMIT TUNING</div>
              <label className="slider-row">
                <span>Token Limit (Burst): <b>{node.gateway.maxTokens}</b></span>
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
                    onReportChange(`Gateway burst token limit set to ${v}. Excess spike traffic returns HTTP 429.`);
                  }}
                />
              </label>
              <label className="slider-row">
                <span>Refresh / Refill: <b>{node.gateway.refillPerSec.toFixed(1)} tok/s</b></span>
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
                    onReportChange(`Gateway token refresh rate set to ${v.toFixed(1)} tokens/second.`);
                  }}
                />
              </label>
              <div className="control-hint">
                Lower burst + refresh to protect downstream Servers and SQLite from spikes.
              </div>
            </div>
          </div>
        )}

        {/* 4. AUTH / JWT VERIFIER */}
        {node.auth && (
          <div className="inspector-section space-y-2">
            <div className="section-label">JWT AUTH GUARD</div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <div className="stat-mini-card">
                <div className="text-[10px] opacity-65">VERIFIED</div>
                <div className="font-bold text-emerald-600">{node.auth.verifiedCount}</div>
              </div>
              <div className="stat-mini-card">
                <div className="text-[10px] opacity-65">BLOCKED 401</div>
                <div className="font-bold text-red-600">{node.auth.rejectedCount}</div>
              </div>
            </div>
            <button
              className={`pixel-btn pixel-btn-xs w-full ${node.auth.requireJwt ? 'pixel-btn-emerald' : 'pixel-btn-red'}`}
              onClick={() => {
                const next = !node.auth!.requireJwt;
                onUpdateNode(node.id, (n) => {
                  if (n.auth) n.auth.requireJwt = next;
                });
                onReportChange(
                  next
                    ? 'JWT Enforcement ENABLED: requests missing valid auth tokens are rejected with 401 before reaching SQLite.'
                    : 'JWT Enforcement DISABLED: Auth Verifier is wide open—unauthenticated writes will breach SQLite Primary!'
                );
              }}
            >
              <ShieldCheck size={12} /> {node.auth.requireJwt ? 'Require Valid JWT (Strict)' : 'Auth Bypassed (Insecure!)'}
            </button>
            <div className="control-hint">
              Place Auth before Compute/DB, then fire an "Unauth POST (Attack)" from Client to see it block with 401!
            </div>
          </div>
        )}

        {/* 5. EDGE CACHE */}
        {node.cache && (
          <div className="space-y-3">
            <div className="inspector-section space-y-2">
              <div className="section-label">CACHE CONTROLS</div>
              {(() => {
                const tot = node.cache.hits + node.cache.misses;
                const pct = tot === 0 ? 0 : Math.round((node.cache.hits / tot) * 100);
                return (
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-emerald-700 font-bold">Hits: {node.cache.hits}</span>
                      <span className="text-amber-700 font-bold">Misses: {node.cache.misses}</span>
                      <b>{pct}%</b>
                    </div>
                    <div className="w-full h-3 bg-slate-200 border border-slate-900 overflow-hidden">
                      <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })()}
              <div className="flex gap-1.5">
                <button
                  className={`pixel-btn pixel-btn-xs flex-1 ${node.cache.enabled ? 'pixel-btn-violet' : ''}`}
                  onClick={() => {
                    const next = !node.cache!.enabled;
                    onUpdateNode(node.id, (n) => {
                      if (n.cache) n.cache.enabled = next;
                    });
                    onReportChange(next ? 'Edge Cache ACTIVE (~6ms hits).' : 'Edge Cache BYPASSED (reads hit downstream).');
                  }}
                >
                  {node.cache.enabled ? 'Cache Active' : 'Bypassed'}
                </button>
                <button
                  className="pixel-btn pixel-btn-xs pixel-btn-red"
                  onClick={() => {
                    onFlushCache(node.id);
                    onReportChange('Flushed cache entries — next reads will miss and repopulate from SQLite.');
                  }}
                >
                  <Trash2 size={11} /> Flush
                </button>
              </div>
              <label className="slider-row">
                <span>TTL (Time-to-Live): <b>{(node.cache.defaultTtlMs / 1000).toFixed(0)}s</b></span>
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
                    onReportChange(`Cache TTL set to ${(v / 1000).toFixed(0)}s.`);
                  }}
                />
              </label>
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
                    onReportChange(on ? 'Write Invalidation ON: fresh reads after writes.' : 'Write Invalidation OFF: stale cache until TTL expires!');
                  }}
                />
              </label>
            </div>
          </div>
        )}

        {/* 6. METHOD / PATH ROUTER */}
        {node.router && (
          <div className="inspector-section space-y-2">
            <div className="section-label">ROUTING MODE</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                className={`pixel-btn pixel-btn-xs ${node.router.mode === 'smart_method' ? 'pixel-btn-sky' : ''}`}
                onClick={() => {
                  onUpdateNode(node.id, (n) => {
                    if (n.router) n.router.mode = 'smart_method';
                  });
                  onReportChange('Router set to Smart Method Split: GET → Cache/Replica, POST → Primary, Jobs → Queue, Uploads → Blob.');
                }}
              >
                Smart Split
              </button>
              <button
                className={`pixel-btn pixel-btn-xs ${node.router.mode === 'broadcast' ? 'pixel-btn-amber' : ''}`}
                onClick={() => {
                  onUpdateNode(node.id, (n) => {
                    if (n.router) n.router.mode = 'broadcast';
                  });
                  onReportChange('Router set to Fan-Out Broadcast: clones every incoming packet down ALL outgoing wires simultaneously!');
                }}
              >
                Fan-Out All
              </button>
            </div>
            <div className="control-hint">
              Smart Split separates reads, writes, jobs, and uploads cleanly; Fan-Out duplicates events to multiple subscribers!
            </div>
          </div>
        )}

        {/* 7. LOAD BALANCER */}
        {node.loadBalancer && (
          <div className="inspector-section space-y-2">
            <div className="section-label">LOAD BALANCING STRATEGY</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                className={`pixel-btn pixel-btn-xs ${node.loadBalancer.strategy === 'round_robin' ? 'pixel-btn-teal' : ''}`}
                onClick={() => {
                  onUpdateNode(node.id, (n) => {
                    if (n.loadBalancer) n.loadBalancer.strategy = 'round_robin';
                  });
                  onReportChange('Load Balancer set to Round-Robin (cycles evenly across all wired healthy targets).');
                }}
              >
                Round-Robin
              </button>
              <button
                className={`pixel-btn pixel-btn-xs ${node.loadBalancer.strategy === 'least_busy' ? 'pixel-btn-teal' : ''}`}
                onClick={() => {
                  onUpdateNode(node.id, (n) => {
                    if (n.loadBalancer) n.loadBalancer.strategy = 'least_busy';
                  });
                  onReportChange('Load Balancer set to Least-Busy (picks the wired worker with fewest active requests).');
                }}
              >
                Least-Busy
              </button>
            </div>
            <button
              className="pixel-btn pixel-btn-xs pixel-btn-sky w-full"
              onClick={() => {
                onAddServerless();
                onReportChange('Added a new Serverless Worker! Wire it to this Load Balancer to share load.');
              }}
            >
              <Plus size={12} /> Add Serverless Worker
            </button>
          </div>
        )}

        {/* 8. CIRCUIT BREAKER */}
        {node.breaker && (
          <div className="inspector-section space-y-2">
            <div className="section-label">CIRCUIT BREAKER STATE</div>
            <div className="grid grid-cols-3 gap-1 text-center text-[10px] font-bold">
              {(['closed', 'half_open', 'open'] as const).map((st) => (
                <div
                  key={st}
                  className={`py-1.5 border border-slate-900 ${
                    node.breaker!.state === st
                      ? st === 'closed'
                        ? 'bg-emerald-500 text-white'
                        : st === 'half_open'
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-red-600 text-white'
                      : 'bg-slate-100 opacity-45'
                  }`}
                >
                  {st.replace('_', '-').toUpperCase()}
                </div>
              ))}
            </div>
            <label className="slider-row">
              <span>Failure Threshold: <b>{node.breaker.failureThreshold} errors</b></span>
              <input
                type="range"
                min={1}
                max={6}
                step={1}
                value={node.breaker.failureThreshold}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateNode(node.id, (n) => {
                    if (n.breaker) n.breaker.failureThreshold = v;
                  });
                  onReportChange(`Circuit Breaker will trip OPEN after ${v} consecutive downstream failures.`);
                }}
              />
            </label>
            <label className="slider-row">
              <span>Recovery Cooldown: <b>{(node.breaker.cooldownMs / 1000).toFixed(0)}s</b></span>
              <input
                type="range"
                min={2000}
                max={12000}
                step={1000}
                value={node.breaker.cooldownMs}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateNode(node.id, (n) => {
                    if (n.breaker) n.breaker.cooldownMs = v;
                  });
                  onReportChange(`Circuit Breaker waits ${(v / 1000).toFixed(0)}s before probing recovery (HALF-OPEN).`);
                }}
              />
            </label>
            <button
              className="pixel-btn pixel-btn-xs pixel-btn-emerald w-full"
              onClick={() => {
                onUpdateNode(node.id, (n) => {
                  if (n.breaker) {
                    n.breaker.state = 'closed';
                    n.breaker.recentFailures = 0;
                    n.breaker.cooldownRemainingMs = 0;
                  }
                });
                onReportChange('Manually reset Circuit Breaker to CLOSED.');
              }}
            >
              Reset to CLOSED
            </button>
          </div>
        )}

        {/* 9. CLOUD WORKER */}
        {node.serverless && (
          <div className="inspector-section space-y-2">
            <div className="section-label">CLOUD WORKER ($0 IDLE)</div>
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
                      : 'bg-slate-100 opacity-45'
                  }`}
                >
                  {st === 'cold_start' ? 'BOOT' : st.toUpperCase()}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                className="pixel-btn pixel-btn-xs pixel-btn-amber"
                onClick={() => {
                  onForceServerlessState(node.id, 'sleeping');
                  onReportChange(`${node.label} forced to SLEEP ($0 idle). Next call pays ${node.serverless!.coldStartMs}ms cold start.`);
                }}
              >
                <Snowflake size={11} /> Force Cold
              </button>
              <button
                className="pixel-btn pixel-btn-xs pixel-btn-emerald"
                onClick={() => {
                  onForceServerlessState(node.id, 'warm');
                  onReportChange(`${node.label} pre-warmed for instant execution.`);
                }}
              >
                <Flame size={11} /> Pre-Warm
              </button>
            </div>
            <label className="slider-row">
              <span>Cold Start Latency: <b>{node.serverless.coldStartMs}ms</b></span>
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
                  onReportChange(`Cold start latency set to ${v}ms.`);
                }}
              />
            </label>
            <label className="slider-row">
              <span>Idle Scale-to-Zero: <b>{(node.serverless.idleTimeoutMs / 1000).toFixed(0)}s</b></span>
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
                  onReportChange(`Worker sleeps after ${(v / 1000).toFixed(0)}s idle.`);
                }}
              />
            </label>
            <label className="slider-row">
              <span>Max Concurrency: <b>{node.serverless.maxConcurrency} req</b></span>
              <input
                type="range"
                min={1}
                max={10}
                step={1}
                value={node.serverless.maxConcurrency}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateNode(node.id, (n) => {
                    if (n.serverless) n.serverless.maxConcurrency = v;
                  });
                  onReportChange(`Serverless concurrency cap set to ${v} (excess parallel requests throttle with 429).`);
                }}
              />
            </label>
          </div>
        )}

        {/* 10. ALWAYS-ON SERVER */}
        {node.server && (
          <div className="inspector-section space-y-2">
            <div className="section-label">ALWAYS-ON SERVER (0MS COLD START)</div>
            <div className="flex justify-between text-xs">
              <span>Live CPU Load</span>
              <b>{node.server.cpuPct}% ({node.server.activeRequests}/{node.server.maxConcurrency} conc)</b>
            </div>
            <div className="w-full h-3 bg-slate-200 border border-slate-900 overflow-hidden">
              <div
                className={`h-full ${node.server.cpuPct > 75 ? 'bg-red-600' : 'bg-sky-500'}`}
                style={{ width: `${node.server.cpuPct}%` }}
              />
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'small', label: 'S $28/m', conc: 4 },
                  { id: 'medium', label: 'M $56/m', conc: 8 },
                  { id: 'large', label: 'L $112/m', conc: 14 },
                ] as const
              ).map((sz) => (
                <button
                  key={sz.id}
                  className={`pixel-btn pixel-btn-xs ${node.server!.instanceSize === sz.id ? 'pixel-btn-sky' : ''}`}
                  onClick={() => {
                    onUpdateNode(node.id, (n) => {
                      if (n.server) {
                        n.server.instanceSize = sz.id;
                        n.server.maxConcurrency = sz.conc;
                      }
                    });
                    onReportChange(`Resized ${node.label} to ${sz.label} (${sz.conc} max concurrent requests — watch the Cloud Cost Meter!).`);
                  }}
                >
                  {sz.label}
                </button>
              ))}
            </div>
            <div className="text-[11px] text-red-600 font-semibold">OOM Crashes: {node.server.crashCount}</div>
            <div className="control-hint">
              Zero cold starts, fixed monthly rent! Exceeding max concurrency triggers a 4.2s OOM Crash reboot.
            </div>
          </div>
        )}

        {/* 11. ASYNC MESSAGE QUEUE */}
        {node.queue && (
          <div className="inspector-section space-y-2">
            <div className="section-label">FIFO QUEUE ({node.queue.pending.length}/{node.queue.maxCapacity})</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                className="pixel-btn pixel-btn-xs pixel-btn-violet"
                onClick={() => {
                  onSendRequest({ type: 'async' });
                  onReportChange('Enqueued healthy background job.');
                }}
              >
                + Job
              </button>
              <button
                className="pixel-btn pixel-btn-xs pixel-btn-red"
                onClick={() => {
                  onSendRequest({ type: 'async', poison: true });
                  onReportChange('Injected Poison Pill — fails 3 retries then moves to DLQ!');
                }}
              >
                <AlertTriangle size={11} /> Poison Pill
              </button>
            </div>
            <label className="slider-row">
              <span>Max Buffer Capacity: <b>{node.queue.maxCapacity} msgs</b></span>
              <input
                type="range"
                min={3}
                max={20}
                step={1}
                value={node.queue.maxCapacity}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateNode(node.id, (n) => {
                    if (n.queue) n.queue.maxCapacity = v;
                  });
                  onReportChange(`Queue capacity set to ${v}. If full (or no consumer wired), extra jobs crash with 503 OVERFLOW!`);
                }}
              />
            </label>
            <label className="slider-row">
              <span>Drain Interval: <b>{node.queue.processingRateMs}ms</b></span>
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
                  onReportChange(`Queue drains 1 message every ${v}ms to wired downstream consumers.`);
                }}
              />
            </label>
            {node.queue.dlq.length > 0 && (
              <button
                className="pixel-btn pixel-btn-xs pixel-btn-emerald w-full"
                onClick={() => {
                  onReplayDlq(node.id);
                  onReportChange('Replayed internal DLQ messages back into FIFO queue!');
                }}
              >
                <RefreshCw size={11} /> Fix & Replay Internal DLQ ({node.queue.dlq.length})
              </button>
            )}
          </div>
        )}

        {/* 12. STANDALONE DLQ */}
        {node.dlq && (
          <div className="inspector-section space-y-2">
            <div className="flex items-center justify-between">
              <div className="section-label mb-0 text-red-700">QUARANTINED ({node.dlq.messages.length})</div>
              {node.dlq.messages.length > 0 && (
                <button
                  className="pixel-btn pixel-btn-xs pixel-btn-emerald"
                  onClick={() => {
                    onReplayDlq(node.id);
                    onReportChange('Fixed poison pills & replayed them out along this DLQ OUT wire!');
                  }}
                >
                  <RefreshCw size={11} /> Fix & Replay
                </button>
              )}
            </div>
            {node.dlq.messages.length === 0 ? (
              <div className="text-[11px] opacity-65 italic">
                Wire a Message Queue OUT → this DLQ IN to catch failed poison pills!
              </div>
            ) : (
              <div className="space-y-1 max-h-32 overflow-auto">
                {node.dlq.messages.map((m) => (
                  <div key={m.id} className="p-1.5 border border-red-800 bg-red-50 text-[10.5px]">
                    <div className="font-bold text-red-800">{m.topic}</div>
                    <div className="text-[10px] text-red-700">{m.errorReason}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 13. BLOB STORAGE */}
        {node.blob && (
          <div className="inspector-section space-y-2">
            <div className="section-label flex items-center gap-1">
              <HardDrive size={12} /> OBJECT / BLOB BUCKET
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <div className="stat-mini-card">
                <div className="text-[10px] opacity-65">FILES</div>
                <div className="font-bold">{node.blob.storedFiles}</div>
              </div>
              <div className="stat-mini-card">
                <div className="text-[10px] opacity-65">STORED</div>
                <div className="font-bold text-emerald-700">{node.blob.totalMb} MB</div>
              </div>
            </div>
            <div className="control-hint">
              Handles File Upload packets cheaply without clogging SQLite. Wiring raw SQL here causes a 400 mismatch!
            </div>
          </div>
        )}

        {/* 14. SQLITE PRIMARY */}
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
                  onReportChange('Switched SQLite to WAL mode (~280ms write locks, streams WAL frames).');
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
                    'Switched to DELETE (Rollback Journal): writes now block BOTH other writes AND concurrent reads (real SQLite lock behavior!).'
                  );
                }}
              >
                Rollback Journal
              </button>
            </div>
            <label className="slider-row mb-2">
              <span>
                PRAGMA busy_timeout: <b>{node.sqlitePrimary.busyTimeoutMs}ms</b>{' '}
                {node.sqlitePrimary.busyTimeoutMs === 0 ? '(Fail Instantly!)' : '(Queue & Wait)'}
              </span>
              <input
                type="range"
                min={0}
                max={1500}
                step={150}
                value={node.sqlitePrimary.busyTimeoutMs}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateNode(node.id, (n) => {
                    if (n.sqlitePrimary) n.sqlitePrimary.busyTimeoutMs = v;
                  });
                  onReportChange(
                    v === 0
                      ? 'PRAGMA busy_timeout = 0ms: overlapping writes immediately fail with 500 SQLITE_BUSY!'
                      : `PRAGMA busy_timeout = ${v}ms: blocked queries wait up to ${v}ms for the lock instead of failing immediately.`
                  );
                }}
              />
            </label>
            <div className="flex items-center justify-between text-[10.5px] mb-1.5">
              <span>Wait Queue: <b>{node.sqlitePrimary.waitingLockCount}</b></span>
              <span>Busy Fails: <b className="text-red-600">{node.sqlitePrimary.busyFailures}</b></span>
            </div>
            <div className="flex gap-1 flex-wrap mb-2">
              {node.sqlitePrimary.walFrames.slice(0, 10).map((f) => (
                <span
                  key={f.frameId}
                  className={`px-1.5 py-0.5 text-[10px] font-bold border border-slate-900 ${
                    f.checkpointed ? 'bg-slate-200 text-slate-600' : 'bg-amber-300 text-slate-950'
                  }`}
                >
                  #{f.frameId}
                </span>
              ))}
            </div>
            <button
              className="pixel-btn pixel-btn-xs pixel-btn-sky w-full"
              onClick={() => {
                onTriggerCheckpoint(node.id);
                onReportChange('Ran PRAGMA wal_checkpoint(TRUNCATE) to fold WAL frames into main DB pages.');
              }}
            >
              <Database size={12} /> Run PRAGMA wal_checkpoint
            </button>
          </div>
        )}

        {/* 15. SQLITE REPLICA */}
        {node.sqliteReplica && (
          <div className="inspector-section space-y-2">
            <div className="section-label">READ-ONLY COPY (FAST READS)</div>
            <button
              className={`pixel-btn pixel-btn-xs w-full ${
                node.sqliteReplica.partitioned ? 'pixel-btn-emerald' : 'pixel-btn-red'
              }`}
              onClick={() => {
                const was = node.sqliteReplica!.partitioned;
                onTogglePartition(node.id);
                onReportChange(was ? 'Healed Network Outage — syncing waiting updates!' : 'Network Outage ENABLED — Copy will return out-of-date data!');
              }}
            >
              {node.sqliteReplica.partitioned ? (
                <>
                  <Wifi size={12} /> Heal Outage &amp; Sync ({node.sqliteReplica.pendingFrames.length} pending)
                </>
              ) : (
                <>
                  <WifiOff size={12} /> Simulate Network Outage
                </>
              )}
            </button>
            <div className="grid grid-cols-3 gap-1 text-center text-[10.5px]">
              <div className="stat-mini-card">
                <div className="text-[9px] opacity-65">SYNCED</div>
                <b>#{node.sqliteReplica.syncedFrameId}</b>
              </div>
              <div className="stat-mini-card">
                <div className="text-[9px] opacity-65">STALE</div>
                <b className="text-amber-600">{node.sqliteReplica.staleReads}</b>
              </div>
              <div className="stat-mini-card">
                <div className="text-[9px] opacity-65">RO CRASH</div>
                <b className="text-red-600">{node.sqliteReplica.readonlyCrashes}</b>
              </div>
            </div>
            <label className="slider-row">
              <span>Replication Lag: <b>{node.sqliteReplica.replicationLagMs}ms</b></span>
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
                  onReportChange(`WAL replication lag set to ${v}ms.`);
                }}
              />
            </label>
          </div>
        )}

        {/* SHARED REAL WASM SQLITE LIVE TABLE VIEWER + SQL CONSOLE */}
        {isSqlite && (
          <div className="inspector-section">
            <div className="flex items-center justify-between mb-2">
              <div className="section-label mb-0 flex items-center gap-1">
                <Terminal size={12} /> REAL SQLITE ({dbTarget.toUpperCase()})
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
                  SQL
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
                {currentTable && (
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
                  <Play size={11} /> Execute SQL on {dbTarget.toUpperCase()}
                </button>
                {sqlResult && (
                  <div className="mt-1">
                    {sqlResult.error ? (
                      <div className="p-2 border border-red-800 bg-red-50 text-red-800 text-[11px]">{sqlResult.error}</div>
                    ) : (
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
                            {sqlResult.rows.slice(0, 8).map((r, ri) => (
                              <tr key={ri}>
                                {r.map((cell, ci) => (
                                  <td key={ci}>{cell === null ? 'NULL' : String(cell)}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* CONNECTIONS EXPLAINER + CUT WIRE */}
        <div className="inspector-section">
          <div className="section-label flex items-center gap-1">
            <Cable size={12} /> CONNECTIONS ({connectedLinks.length} {connectedLinks.length === 1 ? 'WIRE' : 'WIRES'})
          </div>
          {connectedLinks.length === 0 ? (
            <div className="text-[11px] opacity-65 italic">
              Not wired yet! Click the green <b>OUT</b> dot on a computer and click a target to wire.
            </div>
          ) : (
            <div className="space-y-1.5">
              {connectedLinks.map((link) => {
                const isOutgoing = link.from === node.id;
                const otherId = isOutgoing ? link.to : link.from;
                const otherNode = nodeMap.get(otherId);
                const info = describeLink(
                  link,
                  nodeMap.get(link.from)?.label ?? link.from,
                  nodeMap.get(link.to)?.label ?? link.to
                );
                return (
                  <div key={link.id} className="conn-item">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className={`conn-dir ${isOutgoing ? 'conn-out' : 'conn-in'}`}>
                        {isOutgoing ? 'OUT →' : '← IN'} {otherNode?.label ?? otherId}
                      </span>
                      <div className="flex gap-1">
                        {otherNode && (
                          <button type="button" onClick={() => onSelectNode(otherNode.id)} className="conn-jump-btn">
                            Go
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onRemoveLink(link.id);
                            onReportChange(`Cut wire between ${node.label} and ${otherNode?.label ?? otherId}.`);
                          }}
                          className="conn-cut-btn"
                          title="Cut this wire"
                        >
                          <Scissors size={10} />
                        </button>
                      </div>
                    </div>
                    <div className="text-[10px] opacity-80 leading-snug">{info.plainEnglish}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
