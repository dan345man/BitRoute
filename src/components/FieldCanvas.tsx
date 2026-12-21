import React, { useRef, useState } from 'react';
import type { PacketKind, SimLink, SimPacket, SpriteNode } from '../types/simulation';
import { PixelComputerSprite } from '../sprites/pixelSprites';
import { sqliteEngine } from '../engine/sqliteEngine';
import { describeLink, SCENARIO_GUIDES, SPRITE_GUIDES } from '../data/explanations';
import { Plus, Grid, Moon, Sun, GitBranch, Sparkles, BookOpen, Cable, X } from 'lucide-react';

interface FieldCanvasProps {
  nodes: SpriteNode[];
  links: SimLink[];
  packets: SimPacket[];
  selectedNodeId: string | null;
  activeScenario: string;
  simTimeMs: number;
  onSelectNode: (nodeId: string) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onAddServerless: () => void;
  onQuickFire: (type: 'read' | 'write' | 'async') => void;
}

const LOGICAL_W = 1200;
const LOGICAL_H = 700;

const PACKET_COLORS: Record<PacketKind, { bg: string; border: string; text: string }> = {
  http_read: { bg: '#0284c7', border: '#0c4a6e', text: '#ffffff' },
  http_write: { bg: '#d97706', border: '#78350f', text: '#ffffff' },
  http_async: { bg: '#7c3aed', border: '#4c1d95', text: '#ffffff' },
  cache_hit: { bg: '#10b981', border: '#064e3b', text: '#ffffff' },
  rate_limited: { bg: '#dc2626', border: '#7f1d1d', text: '#ffffff' },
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
  sql_write: '#ea580c',
  sql_read: '#14b8a6',
  wal: '#eab308',
};

function getNodeStatusBadge(node: SpriteNode, simTimeMs: number): { text: string; tone: string } {
  if (!node.enabled) return { text: 'OFFLINE', tone: 'bg-slate-600 text-slate-100' };

  if (node.gateway) {
    const t = Math.floor(node.gateway.tokens);
    const tone = t < 1 ? 'bg-red-600 text-white' : t <= 3 ? 'bg-amber-500 text-slate-950' : 'bg-emerald-600 text-white';
    return { text: `TKN ${t}/${node.gateway.maxTokens}`, tone };
  }
  if (node.cache) {
    if (!node.cache.enabled) return { text: 'BYPASSED', tone: 'bg-slate-500 text-white' };
    const total = node.cache.hits + node.cache.misses;
    const pct = total === 0 ? 0 : Math.round((node.cache.hits / total) * 100);
    return { text: `KEYS ${node.cache.entries.length} · ${pct}% HIT`, tone: 'bg-violet-600 text-white' };
  }
  if (node.loadBalancer) {
    return {
      text: node.loadBalancer.strategy === 'round_robin' ? 'ROUND-ROBIN' : 'LEAST-BUSY',
      tone: 'bg-teal-600 text-white',
    };
  }
  if (node.serverless) {
    const fn = node.serverless;
    if (fn.state === 'sleeping') return { text: 'SLEEPING (zZz)', tone: 'bg-indigo-900 text-indigo-200' };
    if (fn.state === 'cold_start')
      return { text: `COLD BOOT ${Math.ceil(fn.bootRemainingMs)}ms`, tone: 'bg-amber-500 text-slate-950 animate-pulse' };
    if (fn.state === 'busy') return { text: `EXEC (${fn.activeRequests})`, tone: 'bg-sky-500 text-white' };
    const sec = Math.max(0, fn.idleRemainingMs / 1000).toFixed(1);
    return { text: `WARM · ${sec}s`, tone: 'bg-emerald-600 text-white' };
  }
  if (node.queue) {
    const dlq = node.queue.dlq.length;
    if (dlq > 0) return { text: `Q:${node.queue.pending.length} · DLQ:${dlq}!`, tone: 'bg-red-600 text-white' };
    return { text: `FIFO:${node.queue.pending.length} · OK:${node.queue.processedCount}`, tone: 'bg-amber-600 text-white' };
  }
  if (node.sqlitePrimary) {
    const counts = sqliteEngine.getRowCounts('primary');
    const totalRows = (counts.users ?? 0) + (counts.orders ?? 0) + (counts.events ?? 0);
    if (node.sqlitePrimary.writeLockMs > 0) {
      return { text: `WRITE LOCK · ${totalRows}r`, tone: 'bg-amber-500 text-slate-950' };
    }
    const pendingWal = node.sqlitePrimary.walFrames.filter((f) => !f.checkpointed).length;
    return { text: `${node.sqlitePrimary.journalMode} · WAL:${pendingWal} · ${totalRows}r`, tone: 'bg-sky-700 text-white' };
  }
  if (node.sqliteReplica) {
    const counts = sqliteEngine.getRowCounts('replica');
    const totalRows = (counts.users ?? 0) + (counts.orders ?? 0) + (counts.events ?? 0);
    if (node.sqliteReplica.partitioned) {
      return {
        text: `PARTITIONED (-${node.sqliteReplica.pendingFrames.length} WAL)`,
        tone: 'bg-red-600 text-white animate-pulse',
      };
    }
    const synced = node.sqliteReplica.syncedFrameId;
    return { text: `EDGE SYNC #${synced} · ${totalRows}r`, tone: 'bg-teal-700 text-white' };
  }

  const lat = node.avgLatencyMs > 0 ? `${node.avgLatencyMs}ms avg` : 'READY';
  void simTimeMs;
  return { text: `REQ:${node.requestsHandled} · ${lat}`, tone: 'bg-slate-800 text-sky-300' };
}

export const FieldCanvas: React.FC<FieldCanvasProps> = ({
  nodes,
  links,
  packets,
  selectedNodeId,
  activeScenario,
  simTimeMs,
  onSelectNode,
  onMoveNode,
  onAddServerless,
  onQuickFire,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [darkField, setDarkField] = useState<boolean>(false);
  const [showWires, setShowWires] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showScenarioGuide, setShowScenarioGuide] = useState<boolean>(true);
  const [hoveredLinkId, setHoveredLinkId] = useState<string | null>(null);
  const [pinnedLinkId, setPinnedLinkId] = useState<string | null>(null);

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

  const clientToLogical = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_W,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent, node: SpriteNode) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onSelectNode(node.id);
    const pt = clientToLogical(e.clientX, e.clientY);
    setDraggingId(node.id);
    setDragOffset({ dx: pt.x - node.x, dy: pt.y - node.y });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingId) return;
    const pt = clientToLogical(e.clientX, e.clientY);
    onMoveNode(draggingId, pt.x - dragOffset.dx, pt.y - dragOffset.dy);
  };

  const handlePointerUp = () => {
    setDraggingId(null);
  };

  const serverlessCount = nodes.filter((n) => n.kind === 'serverless').length;

  return (
    <div className="field-column">
      {/* Clean Non-Overlapping Scenario Explainer Ribbon */}
      {showScenarioGuide && (
        <div className="scenario-ribbon">
          <div className="scenario-ribbon-main">
            <span className="scenario-ribbon-badge">
              <BookOpen size={11} /> {scenarioGuide.title}
            </span>
            <span className="scenario-ribbon-text">
              {scenarioGuide.whatItDemonstrates}{' '}
              <span className="opacity-75">
                <b>Try:</b> {scenarioGuide.whatToWatch[0]}
              </span>
            </span>
          </div>
          <button
            type="button"
            className="guide-close-btn"
            onClick={() => setShowScenarioGuide(false)}
            title="Hide scenario guide"
          >
            <X size={12} />
          </button>
        </div>
      )}

      <div
        ref={containerRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onClick={() => setPinnedLinkId(null)}
        className={`field-stage relative w-full flex-1 overflow-hidden select-none ${
          darkField ? 'field-dark' : 'field-light'
        } ${showGrid ? 'field-grid-on' : ''}`}
      >
        {/* Subtle Zone Watermarks on the blank field */}
        <div className="field-zones-row pointer-events-none">
          <div className="field-zone-tag">INGRESS</div>
          <div className="field-zone-tag">ROUTING · CACHE · QUEUE</div>
          <div className="field-zone-tag">SERVERLESS</div>
          <div className="field-zone-tag">LIVE SQLITE WASM</div>
        </div>

        {/* Interactive Connection Explainer Toast (hover or click any wire) */}
        {activeLinkGuide && (
          <div className="connection-guide-toast" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <div className="flex items-center gap-1.5">
                <Cable size={12} className="text-amber-600" />
                <span className="pixel-heading text-[10px]">{activeLinkGuide.title}</span>
              </div>
              {pinnedLinkId && (
                <button
                  type="button"
                  className="guide-close-btn"
                  onClick={() => setPinnedLinkId(null)}
                  title="Unpin connection info"
                >
                  <X size={11} />
                </button>
              )}
            </div>
            <p className="text-[11px] leading-snug mb-1">{activeLinkGuide.plainEnglish}</p>
            <div className="text-[10px] opacity-75">
              <b>Traffic:</b> {activeLinkGuide.packetTypes}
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
                {/* Visible Wire */}
                <line
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={isHighlighted ? '#0ea5e9' : isPartitionedWal ? '#ef4444' : LINK_COLORS[link.kind]}
                  strokeWidth={isHighlighted ? 4.5 : isPartitionedWal ? 3 : 2.2}
                  strokeDasharray={isPartitionedWal ? '5 7' : link.dashed ? '6 6' : undefined}
                  strokeOpacity={isHighlighted ? 0.95 : darkField ? 0.55 : 0.45}
                />
                {/* Wide Invisible Hit Target for Hover & Click */}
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
              <rect
                x={-w / 2}
                y={-11}
                width={w}
                height={20}
                fill={colors.bg}
                stroke={colors.border}
                strokeWidth={2}
              />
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
        const badge = getNodeStatusBadge(node, simTimeMs);
        const guide = SPRITE_GUIDES[node.kind];
        const leftPct = (node.x / LOGICAL_W) * 100;
        const topPct = (node.y / LOGICAL_H) * 100;

        return (
          <div
            key={node.id}
            onPointerDown={(e) => handlePointerDown(e, node)}
            title={`${node.label}: ${guide.summary}`}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className={`sprite-card ${isSelected ? 'sprite-selected' : ''} ${
              node.activityFlashMs > 0 ? 'sprite-flash' : ''
            } ${node.errorFlashMs > 0 ? 'sprite-error' : ''} ${!node.enabled ? 'sprite-offline' : ''}`}
          >
            {/* Top live telemetry pill */}
            <div className={`sprite-status-pill ${badge.tone}`}>{badge.text}</div>

            {/* Pixel-art Computer Sprite */}
            <div className="sprite-art-box">
              <PixelComputerSprite node={node} size={60} />
            </div>

            {/* Sprite Nameplate */}
            <div className="sprite-nameplate">
              <div className="sprite-title">{node.label}</div>
              <div className="sprite-subtitle">{node.subtitle}</div>
            </div>

            {/* Mini live progress bar for cold start / warm TTL / token bucket */}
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
            {node.gateway && (
              <div className="sprite-mini-bar">
                <div
                  className="sprite-mini-fill bg-sky-400"
                  style={{
                    width: `${(node.gateway.tokens / node.gateway.maxTokens) * 100}%`,
                  }}
                />
              </div>
            )}
          </div>
        );
      })}

      {/* Unified Non-Overlapping Bottom Field Bar */}
      <div className="field-bottom-dock">
        <div className="field-floating-bar">
          <button
            type="button"
            className="pixel-btn pixel-btn-sm"
            onClick={onAddServerless}
            disabled={serverlessCount >= 4}
            title="Add another Serverless Worker computer to share load"
          >
            <Plus size={13} />
            <span>Worker ({serverlessCount}/4)</span>
          </button>

          <button
            type="button"
            className={`pixel-btn pixel-btn-sm ${showScenarioGuide ? 'pixel-btn-sky' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setShowScenarioGuide((v) => !v);
            }}
            title="Show or hide plain-English Scenario Guide"
          >
            <BookOpen size={13} />
            <span>Guide</span>
          </button>

          <button
            type="button"
            className="pixel-btn pixel-btn-sm"
            onClick={() => setShowWires((v) => !v)}
            title="Show or hide connection wires (hover/click wires to inspect)"
          >
            <GitBranch size={13} />
            <span>{showWires ? 'Wires' : 'No Wires'}</span>
          </button>

          <button
            type="button"
            className="pixel-btn pixel-btn-sm"
            onClick={() => setShowGrid((v) => !v)}
            title="Toggle blank field grid"
          >
            <Grid size={13} />
            <span>{showGrid ? 'Grid' : 'Blank'}</span>
          </button>

          <button
            type="button"
            className="pixel-btn pixel-btn-sm"
            onClick={() => setDarkField((v) => !v)}
            title="Switch between Daylight Field and Midnight Field"
          >
            {darkField ? <Sun size={13} /> : <Moon size={13} />}
            <span>{darkField ? 'Light' : 'Dark'}</span>
          </button>
        </div>

        <div className="field-quick-launch">
          <span className="quick-launch-label">
            <Sparkles size={12} /> FIRE:
          </span>
          <button
            type="button"
            className="pixel-btn pixel-btn-sky pixel-btn-sm"
            onClick={() => onQuickFire('read')}
            title="Send a GET read (checks Edge Cache first, then Serverless + SQLite Replica)"
          >
            GET Read
          </button>
          <button
            type="button"
            className="pixel-btn pixel-btn-amber pixel-btn-sm"
            onClick={() => onQuickFire('write')}
            title="Send a POST write (inserts a real row in SQLite Primary, invalidates Cache, syncs WAL)"
          >
            POST Write
          </button>
          <button
            type="button"
            className="pixel-btn pixel-btn-violet pixel-btn-sm"
            onClick={() => onQuickFire('async')}
            title="Send a background job (instant 202 reply via Async Queue, flushed to SQLite later)"
          >
            Async Job
          </button>
        </div>
      </div>
      </div>
    </div>
  );
};
