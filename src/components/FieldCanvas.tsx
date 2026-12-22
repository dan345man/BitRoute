import React, { useRef, useState } from 'react';
import type { AppMode, IncidentRecord, NodeKind, PacketKind, SimLink, SimPacket, SpriteNode } from '../types/simulation';
import { PixelComputerSprite } from '../sprites/pixelSprites';
import { sqliteEngine } from '../engine/sqliteEngine';
import { describeLink, SCENARIO_GUIDES, SPRITE_GUIDES } from '../data/explanations';
import {
  Grid,
  Moon,
  Sun,
  GitBranch,
  Sparkles,
  BookOpen,
  Cable,
  X,
  Scissors,
  Trash2,
  AlertOctagon,
  Eraser,
} from 'lucide-react';

interface FieldCanvasProps {
  mode: AppMode;
  nodes: SpriteNode[];
  links: SimLink[];
  packets: SimPacket[];
  incidents: IncidentRecord[];
  selectedNodeId: string | null;
  activeScenario: string;
  simTimeMs: number;
  onSelectNode: (nodeId: string) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onDropNewNode: (kind: NodeKind, x: number, y: number) => void;
  onRemoveNode: (nodeId: string) => void;
  onAddLink: (fromId: string, toId: string) => void;
  onRemoveLink: (linkId: string) => void;
  onClearCanvas: () => void;
  onClearIncidents: () => void;
  onQuickFire: (type: 'read' | 'write' | 'async' | 'blob') => void;
}

const LOGICAL_W = 1200;
const LOGICAL_H = 700;

const PACKET_COLORS: Record<PacketKind, { bg: string; border: string; text: string }> = {
  http_read: { bg: '#0284c7', border: '#0c4a6e', text: '#ffffff' },
  http_write: { bg: '#d97706', border: '#78350f', text: '#ffffff' },
  http_async: { bg: '#7c3aed', border: '#4c1d95', text: '#ffffff' },
  http_blob: { bg: '#65a30d', border: '#365314', text: '#ffffff' },
  cache_hit: { bg: '#10b981', border: '#064e3b', text: '#ffffff' },
  rate_limited: { bg: '#dc2626', border: '#7f1d1d', text: '#ffffff' },
  auth_denied: { bg: '#e11d48', border: '#881337', text: '#ffffff' },
  sql_read: { bg: '#0d9488', border: '#134e4a', text: '#ffffff' },
  sql_write: { bg: '#ea580c', border: '#7c2d12', text: '#ffffff' },
  wal_sync: { bg: '#eab308', border: '#713f12', text: '#1e293b' },
  queue_msg: { bg: '#9333ea', border: '#581c87', text: '#ffffff' },
  queue_dlq: { bg: '#be123c', border: '#881337', text: '#ffffff' },
  response_ok: { bg: '#16a34a', border: '#14532d', text: '#ffffff' },
  response_err: { bg: '#ef4444', border: '#7f1d1d', text: '#ffffff' },
};

const LINK_COLORS: Record<SimLink['kind'], string> = {
  http: '#64748b',
  cache: '#8b5cf6',
  compute: '#0ea5e9',
  queue: '#d97706',
  dlq: '#e11d48',
  sql_write: '#ea580c',
  sql_read: '#14b8a6',
  wal: '#eab308',
  custom: '#3b82f6',
};

function getNodeStatusBadge(node: SpriteNode): { text: string; tone: string } {
  if (node.crashText && node.errorFlashMs > 0) {
    return { text: node.crashText, tone: 'bg-red-600 text-white animate-pulse' };
  }
  if (!node.enabled) return { text: 'OFFLINE', tone: 'bg-slate-600 text-slate-100' };

  if (node.cron) {
    const rem = Math.max(0, (node.cron.intervalMs - node.cron.timerMs) / 1000).toFixed(1);
    return { text: `TICK ${rem}s · #${node.cron.runsCount}`, tone: 'bg-amber-600 text-white' };
  }
  if (node.gateway) {
    const t = Math.floor(node.gateway.tokens);
    const tone = t < 1 ? 'bg-red-600 text-white' : t <= 3 ? 'bg-amber-500 text-slate-950' : 'bg-emerald-600 text-white';
    return { text: `TKN ${t}/${node.gateway.maxTokens}`, tone };
  }
  if (node.auth) {
    return {
      text: node.auth.requireJwt ? `JWT ON · 401:${node.auth.rejectedCount}` : 'AUTH OPEN!',
      tone: node.auth.requireJwt ? 'bg-indigo-700 text-white' : 'bg-amber-500 text-slate-950',
    };
  }
  if (node.cache) {
    if (!node.cache.enabled) return { text: 'BYPASSED', tone: 'bg-slate-500 text-white' };
    const total = node.cache.hits + node.cache.misses;
    const pct = total === 0 ? 0 : Math.round((node.cache.hits / total) * 100);
    return { text: `KEYS ${node.cache.entries.length} · ${pct}% HIT`, tone: 'bg-violet-600 text-white' };
  }
  if (node.router) {
    return {
      text: node.router.mode === 'broadcast' ? 'FAN-OUT' : `R:${node.router.routedReads} W:${node.router.routedWrites}`,
      tone: 'bg-sky-700 text-white',
    };
  }
  if (node.loadBalancer) {
    return {
      text: node.loadBalancer.strategy === 'round_robin' ? 'ROUND-ROBIN' : 'LEAST-BUSY',
      tone: 'bg-teal-600 text-white',
    };
  }
  if (node.breaker) {
    if (node.breaker.state === 'open') {
      return { text: `OPEN (${Math.ceil(node.breaker.cooldownRemainingMs / 1000)}s)`, tone: 'bg-red-600 text-white animate-pulse' };
    }
    if (node.breaker.state === 'half_open') {
      return { text: 'HALF-OPEN', tone: 'bg-amber-500 text-slate-950' };
    }
    return { text: `CLOSED · ERR:${node.breaker.recentFailures}`, tone: 'bg-emerald-600 text-white' };
  }
  if (node.serverless) {
    const fn = node.serverless;
    if (fn.state === 'sleeping') return { text: 'SLEEP ($0)', tone: 'bg-indigo-900 text-indigo-200' };
    if (fn.state === 'cold_start')
      return { text: `BOOT ${Math.ceil(fn.bootRemainingMs)}ms`, tone: 'bg-amber-500 text-slate-950 animate-pulse' };
    if (fn.state === 'busy') return { text: `EXEC (${fn.activeRequests})`, tone: 'bg-sky-500 text-white' };
    const sec = Math.max(0, fn.idleRemainingMs / 1000).toFixed(1);
    return { text: `WARM · ${sec}s`, tone: 'bg-emerald-600 text-white' };
  }
  if (node.server) {
    if (node.server.crashedMs > 0) {
      return { text: `CRASHED ${(node.server.crashedMs / 1000).toFixed(1)}s`, tone: 'bg-red-600 text-white animate-pulse' };
    }
    return {
      text: `CPU ${node.server.cpuPct}% · ${node.server.activeRequests}/${node.server.maxConcurrency}`,
      tone: node.server.cpuPct > 75 ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-emerald-400',
    };
  }
  if (node.queue) {
    const dlq = node.queue.dlq.length;
    const cap = `${node.queue.pending.length}/${node.queue.maxCapacity}`;
    if (dlq > 0) return { text: `Q:${cap} · DLQ:${dlq}!`, tone: 'bg-red-600 text-white' };
    return { text: `FIFO ${cap} · OK:${node.queue.processedCount}`, tone: 'bg-amber-600 text-white' };
  }
  if (node.dlq) {
    const cnt = node.dlq.messages.length;
    return { text: `POISON: ${cnt}`, tone: cnt > 0 ? 'bg-red-600 text-white animate-pulse' : 'bg-slate-700 text-slate-100' };
  }
  if (node.sqlitePrimary) {
    const counts = sqliteEngine.getRowCounts('primary');
    const totalRows = (counts.users ?? 0) + (counts.orders ?? 0) + (counts.events ?? 0);
    if (node.sqlitePrimary.writeLockMs > 0) {
      return { text: `LOCKED · ${totalRows}r`, tone: 'bg-amber-500 text-slate-950' };
    }
    const pendingWal = node.sqlitePrimary.walFrames.filter((f) => !f.checkpointed).length;
    return { text: `${node.sqlitePrimary.journalMode} · W:${pendingWal} · ${totalRows}r`, tone: 'bg-sky-700 text-white' };
  }
  if (node.sqliteReplica) {
    const counts = sqliteEngine.getRowCounts('replica');
    const totalRows = (counts.users ?? 0) + (counts.orders ?? 0) + (counts.events ?? 0);
    if (node.sqliteReplica.partitioned) {
      return { text: `PART (-${node.sqliteReplica.pendingFrames.length} WAL)`, tone: 'bg-red-600 text-white animate-pulse' };
    }
    return { text: `SYNC #${node.sqliteReplica.syncedFrameId} · ${totalRows}r`, tone: 'bg-teal-700 text-white' };
  }
  if (node.blob) {
    return { text: `${node.blob.storedFiles} FILES · ${node.blob.totalMb}MB`, tone: 'bg-emerald-600 text-white' };
  }

  const lat = node.avgLatencyMs > 0 ? `${node.avgLatencyMs}ms` : 'READY';
  return { text: `REQ:${node.requestsHandled} · ${lat}`, tone: 'bg-slate-800 text-sky-300' };
}

export const FieldCanvas: React.FC<FieldCanvasProps> = ({
  mode,
  nodes,
  links,
  packets,
  incidents,
  selectedNodeId,
  activeScenario,
  simTimeMs,
  onSelectNode,
  onMoveNode,
  onDropNewNode,
  onRemoveNode,
  onAddLink,
  onRemoveLink,
  onClearCanvas,
  onClearIncidents,
  onQuickFire,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [wiringFromId, setWiringFromId] = useState<string | null>(null);
  const [cursorLogical, setCursorLogical] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [darkField, setDarkField] = useState<boolean>(false);
  const [showWires, setShowWires] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showScenarioGuide, setShowScenarioGuide] = useState<boolean>(true);
  const [showIncidentsDrawer, setShowIncidentsDrawer] = useState<boolean>(false);
  const [hoveredLinkId, setHoveredLinkId] = useState<string | null>(null);
  const [pinnedLinkId, setPinnedLinkId] = useState<string | null>(null);

  void simTimeMs;

  const nodeMap = new Map<string, SpriteNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  const activeLinkId = pinnedLinkId ?? hoveredLinkId;
  const activeLink = activeLinkId ? links.find((l) => l.id === activeLinkId) ?? null : null;
  const activeLinkGuide = activeLink
    ? describeLink(
        activeLink,
        nodeMap.get(activeLink.from)?.label ?? activeLink.from,
        nodeMap.get(activeLink.to)?.label ?? activeLink.to
      )
    : null;

  const scenarioGuide = SCENARIO_GUIDES[activeScenario] ?? SCENARIO_GUIDES.sandbox;
  const wiringFromNode = wiringFromId ? nodeMap.get(wiringFromId) ?? null : null;
  const crashCount = incidents.reduce((sum, i) => sum + i.count, 0);

  const clientToLogical = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  };

  const handleNodePointerDown = (e: React.PointerEvent, node: SpriteNode) => {
    e.stopPropagation();
    // If currently wiring from another node, clicking this node finishes the wire!
    if (wiringFromId && wiringFromId !== node.id) {
      onAddLink(wiringFromId, node.id);
      setWiringFromId(null);
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onSelectNode(node.id);
    const pt = clientToLogical(e.clientX, e.clientY);
    setDraggingId(node.id);
    setDragOffset({ dx: pt.x - node.x, dy: pt.y - node.y });
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    const pt = clientToLogical(e.clientX, e.clientY);
    if (wiringFromId) setCursorLogical(pt);
    if (draggingId) onMoveNode(draggingId, pt.x - dragOffset.dx, pt.y - dragOffset.dy);
  };

  const handleStagePointerUp = () => {
    setDraggingId(null);
  };

  const handleStartWire = (e: React.PointerEvent, nodeId: string) => {
    e.stopPropagation();
    const pt = clientToLogical(e.clientX, e.clientY);
    setCursorLogical(pt);
    setWiringFromId((prev) => (prev === nodeId ? null : nodeId));
  };

  const handleCompleteWire = (e: React.PointerEvent, targetId: string) => {
    e.stopPropagation();
    if (wiringFromId && wiringFromId !== targetId) {
      onAddLink(wiringFromId, targetId);
      setWiringFromId(null);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-lsslsi-kind')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    const kind = e.dataTransfer.getData('application/x-lsslsi-kind') as NodeKind;
    if (!kind) return;
    e.preventDefault();
    const pt = clientToLogical(e.clientX, e.clientY);
    onDropNewNode(kind, pt.x, pt.y);
  };

  return (
    <div className="field-column">
      {/* Clean Non-Overlapping Scenario / Mode Ribbon */}
      {showScenarioGuide && (
        <div className="scenario-ribbon">
          <div className="scenario-ribbon-main">
            <span className="scenario-ribbon-badge">
              <BookOpen size={11} /> {scenarioGuide.title}
            </span>
            <span className="scenario-ribbon-text">
              {scenarioGuide.whatItDemonstrates}{' '}
              <span className="opacity-75">
                <b>Tip:</b> {scenarioGuide.whatToWatch[0]}
              </span>
            </span>
          </div>
          <button
            type="button"
            className="guide-close-btn"
            onClick={() => setShowScenarioGuide(false)}
            title="Hide guide ribbon"
          >
            <X size={12} />
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onClick={() => {
          setPinnedLinkId(null);
          setWiringFromId(null);
        }}
        className={`field-stage relative w-full flex-1 overflow-hidden select-none ${
          darkField ? 'field-dark' : 'field-light'
        } ${showGrid ? 'field-grid-on' : ''} ${wiringFromId ? 'cursor-crosshair' : ''}`}
      >
        {/* Zone Watermarks */}
        <div className="field-zones-row pointer-events-none">
          <div className="field-zone-tag">INGRESS & SECURITY</div>
          <div className="field-zone-tag">CACHE · ROUTING · QUEUES</div>
          <div className="field-zone-tag">SERVERLESS & SERVERS</div>
          <div className="field-zone-tag">SQLITE WASM & STORAGE</div>
        </div>

        {/* Empty Canvas Prompt */}
        {nodes.length === 0 && (
          <div className="empty-canvas-prompt pointer-events-none">
            <div className="pixel-heading text-sm mb-1">BLANK BACKEND FIELD</div>
            <div className="text-xs opacity-75">
              Drag parts from the left <b>BACKEND PARTS</b> toolbox (start with <b>Client Traffic</b>), then wire{' '}
              <b>OUT → IN</b> dots!
            </div>
          </div>
        )}

        {/* Active Wiring Mode Banner */}
        {wiringFromNode && (
          <div className="wiring-banner">
            <Cable size={13} />
            <span>
              Wiring from <b>{wiringFromNode.label}</b> — click any target computer (or its blue <b>IN</b> dot) to connect,
              or click blank field to cancel.
            </span>
          </div>
        )}

        {/* Incident Diagnostics Alert Button & Drawer */}
        {incidents.length > 0 && (
          <div className="incident-dock" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setShowIncidentsDrawer((v) => !v)}
              className="pixel-btn pixel-btn-xs pixel-btn-red animate-pulse"
            >
              <AlertOctagon size={13} />
              <span>
                {incidents.length} Backend Problem{incidents.length > 1 ? 's' : ''} ({crashCount})
              </span>
            </button>

            {showIncidentsDrawer && (
              <div className="incident-drawer">
                <div className="flex items-center justify-between mb-2">
                  <span className="pixel-heading text-[10px] text-red-700">LIVE CRASH & WIRING DIAGNOSIS</span>
                  <div className="flex gap-1">
                    <button type="button" className="pixel-btn pixel-btn-xs" onClick={onClearIncidents}>
                      Clear
                    </button>
                    <button
                      type="button"
                      className="pixel-btn pixel-btn-xs"
                      onClick={() => setShowIncidentsDrawer(false)}
                    >
                      <X size={11} />
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5 max-h-56 overflow-auto">
                  {incidents.map((inc) => (
                    <div
                      key={inc.id}
                      onClick={() => onSelectNode(inc.nodeId)}
                      className={`incident-card ${inc.severity === 'crash' ? 'incident-crash' : 'incident-warn'}`}
                    >
                      <div className="flex items-center justify-between gap-1 font-bold text-[10.5px]">
                        <span>
                          [{inc.code}] {inc.title}
                        </span>
                        <span className="px-1 bg-slate-900 text-white text-[9px]">×{inc.count}</span>
                      </div>
                      <div className="text-[10px] mt-0.5 leading-snug">{inc.why}</div>
                      <div className="text-[10px] mt-1 font-semibold text-emerald-800">Fix: {inc.howToFix}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Connection Explainer & Cut Wire Toast */}
        {activeLink && activeLinkGuide && (
          <div className="connection-guide-toast" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Cable size={12} className="text-amber-600 flex-shrink-0" />
                <span className="pixel-heading text-[10px] truncate">{activeLinkGuide.title}</span>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  type="button"
                  className="pixel-btn pixel-btn-xs pixel-btn-red"
                  onClick={() => {
                    onRemoveLink(activeLink.id);
                    setPinnedLinkId(null);
                    setHoveredLinkId(null);
                  }}
                  title="Cut / delete this wire"
                >
                  <Scissors size={11} /> Cut Wire
                </button>
                {pinnedLinkId && (
                  <button
                    type="button"
                    className="guide-close-btn"
                    onClick={() => setPinnedLinkId(null)}
                    title="Close"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] leading-snug mb-0.5">{activeLinkGuide.plainEnglish}</p>
            <div className="text-[10px] opacity-75">
              <b>Traffic:</b> {activeLinkGuide.packetTypes} · <i>Click wire to pin or cut</i>
            </div>
          </div>
        )}

        {/* SVG Wires & Packets Layer */}
        <svg
          viewBox={`0 0 ${LOGICAL_W} ${LOGICAL_H}`}
          preserveAspectRatio="none"
          className="absolute inset-0 w-full h-full"
          style={{ pointerEvents: 'none' }}
        >
          <defs>
            <marker id="arrow-wire" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
            </marker>
          </defs>

          {/* Live Preview Wire while connecting OUT -> IN */}
          {wiringFromNode && (
            <line
              x1={wiringFromNode.x + 56}
              y1={wiringFromNode.y}
              x2={cursorLogical.x}
              y2={cursorLogical.y}
              stroke="#10b981"
              strokeWidth={3.5}
              strokeDasharray="6 5"
            />
          )}

          {/* Connection Cables */}
          {showWires &&
            links.map((link) => {
              const from = nodeMap.get(link.from);
              const to = nodeMap.get(link.to);
              if (!from || !to) return null;

              const isPartitionedWal = link.kind === 'wal' && to.sqliteReplica?.partitioned;
              const isHighlighted = activeLinkId === link.id;
              const mx = (from.x + to.x) / 2;
              const my = (from.y + to.y) / 2;

              return (
                <g key={link.id}>
                  <line
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke={isHighlighted ? '#0ea5e9' : isPartitionedWal ? '#ef4444' : LINK_COLORS[link.kind]}
                    strokeWidth={isHighlighted ? 4.5 : isPartitionedWal ? 3 : 2.3}
                    strokeDasharray={isPartitionedWal ? '5 7' : link.dashed ? '6 6' : undefined}
                    strokeOpacity={isHighlighted ? 0.95 : darkField ? 0.6 : 0.48}
                    markerEnd="url(#arrow-wire)"
                  />
                  {/* Wide Click/Hover Hit Target */}
                  <line
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke="transparent"
                    strokeWidth={16}
                    style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                    onMouseEnter={() => setHoveredLinkId(link.id)}
                    onMouseLeave={() => setHoveredLinkId((prev) => (prev === link.id ? null : prev))}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPinnedLinkId((prev) => (prev === link.id ? null : link.id));
                    }}
                  />
                  {link.label && (
                    <g
                      transform={`translate(${mx}, ${my})`}
                      style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                      onMouseEnter={() => setHoveredLinkId(link.id)}
                      onMouseLeave={() => setHoveredLinkId((prev) => (prev === link.id ? null : prev))}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPinnedLinkId((prev) => (prev === link.id ? null : link.id));
                      }}
                    >
                      <rect
                        x={-link.label.length * 3.3 - 5}
                        y={-9}
                        width={link.label.length * 6.6 + 10}
                        height={16}
                        rx={2}
                        fill={isHighlighted ? '#0284c7' : darkField ? '#0f172a' : '#f4f5ef'}
                        stroke={isHighlighted ? '#0c4a6e' : isPartitionedWal ? '#ef4444' : darkField ? '#334155' : '#cbd5e1'}
                        strokeWidth={isHighlighted ? 1.5 : 1}
                      />
                      <text
                        textAnchor="middle"
                        y={3}
                        fontSize={9.5}
                        fontFamily="'JetBrains Mono', monospace"
                        fontWeight={600}
                        fill={isHighlighted ? '#ffffff' : isPartitionedWal ? '#ef4444' : darkField ? '#94a3b8' : '#475569'}
                      >
                        {isPartitionedWal ? '✕ PARTITIONED' : link.label}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

          {/* Animated Pixel Data Packets */}
          {packets.map((pkt) => {
            const from = nodeMap.get(pkt.fromId);
            const to = nodeMap.get(pkt.toId);
            if (!from || !to) return null;

            const x = from.x + (to.x - from.x) * pkt.progress;
            const y = from.y + (to.y - from.y) * pkt.progress;
            const colors = PACKET_COLORS[pkt.kind];
            const w = Math.max(46, pkt.label.length * 6.2 + 12);

            return (
              <g key={pkt.id} transform={`translate(${x}, ${y})`} style={{ pointerEvents: 'none' }}>
                <rect x={-w / 2 + 2} y={-9} width={w} height={20} fill="rgba(15,23,42,0.3)" />
                <rect x={-w / 2} y={-11} width={w} height={20} fill={colors.bg} stroke={colors.border} strokeWidth={2} />
                <text
                  textAnchor="middle"
                  y={2}
                  fontSize={9.5}
                  fontFamily="'JetBrains Mono', monospace"
                  fontWeight={700}
                  fill={colors.text}
                >
                  {pkt.label}
                </text>
              </g>
            );
          })}
        </svg>

        {/* Interactive Computer Sprites Layer */}
        {nodes.map((node) => {
          const isSelected = node.id === selectedNodeId;
          const badge = getNodeStatusBadge(node);
          const guide = SPRITE_GUIDES[node.kind];
          const leftPct = (node.x / LOGICAL_W) * 100;
          const topPct = (node.y / LOGICAL_H) * 100;
          const isWireTarget = Boolean(wiringFromId && wiringFromId !== node.id);

          return (
            <div
              key={node.id}
              onPointerDown={(e) => handleNodePointerDown(e, node)}
              onClick={(e) => e.stopPropagation()}
              title={`${node.label}: ${guide.summary}`}
              style={{
                left: `${leftPct}%`,
                top: `${topPct}%`,
                transform: 'translate(-50%, -50%)',
              }}
              className={`sprite-card ${isSelected ? 'sprite-selected' : ''} ${
                node.activityFlashMs > 0 ? 'sprite-flash' : ''
              } ${node.errorFlashMs > 0 ? 'sprite-error' : ''} ${!node.enabled ? 'sprite-offline' : ''} ${
                isWireTarget ? 'sprite-wire-target' : ''
              }`}
            >
              {/* Quick Delete Sprite Button (visible when selected) */}
              {isSelected && (
                <button
                  type="button"
                  className="sprite-delete-btn"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveNode(node.id);
                  }}
                  title={`Delete ${node.label}`}
                >
                  <Trash2 size={10} />
                </button>
              )}

              {/* Left IN Port */}
              {node.kind !== 'client' && node.kind !== 'cron' && (
                <button
                  type="button"
                  className={`port-dot port-in ${isWireTarget ? 'port-pulse' : ''}`}
                  onPointerDown={(e) => handleCompleteWire(e, node.id)}
                  onPointerUp={(e) => handleCompleteWire(e, node.id)}
                  onClick={(e) => e.stopPropagation()}
                  title={`IN port (${node.label}) — connect wires here`}
                />
              )}

              {/* Right OUT Port */}
              <button
                type="button"
                className={`port-dot port-out ${wiringFromId === node.id ? 'port-active' : ''}`}
                onPointerDown={(e) => handleStartWire(e, node.id)}
                onClick={(e) => e.stopPropagation()}
                title={`OUT port (${node.label}) — click or drag to wire to another computer`}
              />

              {/* Top live telemetry pill */}
              <div className={`sprite-status-pill ${badge.tone}`}>{badge.text}</div>

              {/* Pixel-art Computer Sprite */}
              <div className="sprite-art-box">
                <PixelComputerSprite node={node} size={56} />
              </div>

              {/* Sprite Nameplate */}
              <div className="sprite-nameplate">
                <div className="sprite-title">{node.label}</div>
                <div className="sprite-subtitle">{node.subtitle}</div>
              </div>

              {/* Mini live progress bar */}
              {node.serverless && node.serverless.state === 'cold_start' && (
                <div className="sprite-mini-bar">
                  <div
                    className="sprite-mini-fill bg-amber-400"
                    style={{
                      width: `${Math.max(
                        5,
                        100 - (node.serverless.bootRemainingMs / node.serverless.coldStartMs) * 100
                      )}%`,
                    }}
                  />
                </div>
              )}
              {node.serverless && node.serverless.state === 'warm' && (
                <div className="sprite-mini-bar">
                  <div
                    className="sprite-mini-fill bg-emerald-400"
                    style={{
                      width: `${Math.max(
                        2,
                        (node.serverless.idleRemainingMs / node.serverless.idleTimeoutMs) * 100
                      )}%`,
                    }}
                  />
                </div>
              )}
              {node.server && node.server.crashedMs === 0 && (
                <div className="sprite-mini-bar">
                  <div
                    className={`sprite-mini-fill ${node.server.cpuPct > 75 ? 'bg-red-600' : 'bg-sky-400'}`}
                    style={{ width: `${node.server.cpuPct}%` }}
                  />
                </div>
              )}
              {node.gateway && (
                <div className="sprite-mini-bar">
                  <div
                    className="sprite-mini-fill bg-sky-400"
                    style={{ width: `${(node.gateway.tokens / node.gateway.maxTokens) * 100}%` }}
                  />
                </div>
              )}
            </div>
          );
        })}

        {/* Bottom Dock */}
        <div className="field-bottom-dock">
          <div className="field-floating-bar">
            {mode === 'v2_builder' && (
              <button
                type="button"
                className="pixel-btn pixel-btn-sm pixel-btn-red"
                onClick={onClearCanvas}
                title="Clear all sprites & wires for a 100% blank canvas"
              >
                <Eraser size={13} />
                <span>Clear</span>
              </button>
            )}

            <button
              type="button"
              className={`pixel-btn pixel-btn-sm ${showScenarioGuide ? 'pixel-btn-sky' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setShowScenarioGuide((v) => !v);
              }}
              title="Toggle Guide Ribbon"
            >
              <BookOpen size={13} />
              <span>Guide</span>
            </button>

            <button
              type="button"
              className="pixel-btn pixel-btn-sm"
              onClick={() => setShowWires((v) => !v)}
              title="Toggle wires"
            >
              <GitBranch size={13} />
              <span>{showWires ? 'Wires' : 'No Wires'}</span>
            </button>

            <button
              type="button"
              className="pixel-btn pixel-btn-sm"
              onClick={() => setShowGrid((v) => !v)}
              title="Toggle grid"
            >
              <Grid size={13} />
              <span>{showGrid ? 'Grid' : 'Blank'}</span>
            </button>

            <button
              type="button"
              className="pixel-btn pixel-btn-sm"
              onClick={() => setDarkField((v) => !v)}
              title="Light / Dark Field"
            >
              {darkField ? <Sun size={13} /> : <Moon size={13} />}
              <span>{darkField ? 'Light' : 'Dark'}</span>
            </button>
          </div>

          <div className="field-quick-launch">
            <span className="quick-launch-label">
              <Sparkles size={12} /> FIRE:
            </span>
            <button type="button" className="pixel-btn pixel-btn-sky pixel-btn-sm" onClick={() => onQuickFire('read')}>
              GET
            </button>
            <button type="button" className="pixel-btn pixel-btn-amber pixel-btn-sm" onClick={() => onQuickFire('write')}>
              POST
            </button>
            <button type="button" className="pixel-btn pixel-btn-violet pixel-btn-sm" onClick={() => onQuickFire('async')}>
              Job
            </button>
            <button type="button" className="pixel-btn pixel-btn-emerald pixel-btn-sm" onClick={() => onQuickFire('blob')}>
              Upload
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
