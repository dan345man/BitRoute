import React, { useEffect, useRef, useState } from 'react';
import type {
  AppMode,
  ChallengeRuntimeState,
  FloatingPopup,
  IncidentRecord,
  NodeKind,
  PacketKind,
  PortName,
  SimLink,
  SimPacket,
  SpriteNode,
} from '../types/simulation';
import { PixelComputerSprite } from '../sprites/pixelSprites';
import { sqliteEngine } from '../engine/sqliteEngine';
import { describeLink, SCENARIO_GUIDES, SPRITE_GUIDES } from '../data/explanations';
import { ChallengeHud } from './ChallengeHud';
import { TutorialChecklist } from './TutorialChecklist';
import type { SimulationSnapshot } from '../types/simulation';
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
  ZoomIn,
  ZoomOut,
  Maximize2,
  Magnet,
} from 'lucide-react';

interface FieldCanvasProps {
  snapshot: SimulationSnapshot;
  mode: AppMode;
  nodes: SpriteNode[];
  links: SimLink[];
  packets: SimPacket[];
  popups: FloatingPopup[];
  incidents: IncidentRecord[];
  challengeState: ChallengeRuntimeState | null;
  completedChallenges: Record<string, number>;
  selectedNodeId: string | null;
  selectedLinkId: string | null;
  activeScenario: string;
  onSelectNode: (nodeId: string | null) => void;
  onSelectLink: (linkId: string | null) => void;
  onMoveNode: (nodeId: string, x: number, y: number, snapGrid: boolean) => void;
  onNodeMoveStart: () => void;
  onDropNewNode: (kind: NodeKind, x: number, y: number) => void;
  onRemoveNode: (nodeId: string) => void;
  onAddLink: (fromId: string, toId: string, fromPort: PortName) => void;
  onRemoveLink: (linkId: string) => void;
  onClearCanvas: () => void;
  onClearIncidents: () => void;
  onQuickFire: (type: 'read' | 'write' | 'async' | 'blob') => void;
  onSelectChallenge: (id: string) => void;
  onStartChallengeWave: () => void;
  onStopChallengeWave: () => void;
  onJumpToMode: (mode: AppMode) => void;
}

interface PortSpec {
  name: PortName;
  label: string;
  color: string;
  yOffsetPct: number; // 0..100 vertical % along right edge
  yOffsetPx: number; // pixel offset from node center y
}

function getOutputPorts(kind: NodeKind): PortSpec[] {
  if (kind === 'router') {
    return [
      { name: 'get', label: 'READ', color: '#0284c7', yOffsetPct: 22, yOffsetPx: -30 },
      { name: 'post', label: 'SAVE', color: '#d97706', yOffsetPct: 44, yOffsetPx: -8 },
      { name: 'job', label: 'JOB', color: '#7c3aed', yOffsetPct: 66, yOffsetPx: 14 },
      { name: 'blob', label: 'FILE', color: '#65a30d', yOffsetPct: 86, yOffsetPx: 34 },
    ];
  }
  if (kind === 'cache') {
    return [{ name: 'miss', label: 'MISS', color: '#7c3aed', yOffsetPct: 50, yOffsetPx: 0 }];
  }
  if (kind === 'queue') {
    return [
      { name: 'out', label: 'OUT', color: '#22c55e', yOffsetPct: 36, yOffsetPx: -16 },
      { name: 'dlq', label: 'FAIL', color: '#e11d48', yOffsetPct: 72, yOffsetPx: 22 },
    ];
  }
  if (kind === 'sqlite_primary') {
    return [{ name: 'wal', label: 'SYNC', color: '#eab308', yOffsetPct: 50, yOffsetPx: 0 }];
  }
  return [{ name: 'out', label: '', color: '#22c55e', yOffsetPct: 50, yOffsetPx: 0 }];
}

function getPortOffsetY(node: SpriteNode, portName?: PortName): number {
  const ports = getOutputPorts(node.kind);
  const found = ports.find((p) => p.name === portName);
  return found ? found.yOffsetPx : 0;
}

function cubicBezierPoint(
  t: number,
  x0: number,
  y0: number,
  cx1: number,
  cy1: number,
  cx2: number,
  cy2: number,
  x3: number,
  y3: number
): { x: number; y: number } {
  const mt = 1 - t;
  const x = mt * mt * mt * x0 + 3 * mt * mt * t * cx1 + 3 * mt * t * t * cx2 + t * t * t * x3;
  const y = mt * mt * mt * y0 + 3 * mt * mt * t * cy1 + 3 * mt * t * t * cy2 + t * t * t * y3;
  return { x, y };
}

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
  custom: '#65a30d',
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
    if (node.breaker.state === 'half_open') return { text: 'HALF-OPEN', tone: 'bg-amber-500 text-slate-950' };
    return { text: `CLOSED · ERR:${node.breaker.recentFailures}`, tone: 'bg-emerald-600 text-white' };
  }
  if (node.serverless) {
    const fn = node.serverless;
    if (fn.state === 'sleeping') return { text: 'SLEEP ($0)', tone: 'bg-indigo-900 text-indigo-200' };
    if (fn.state === 'cold_start')
      return { text: `BOOT ${Math.ceil(fn.bootRemainingMs)}ms`, tone: 'bg-amber-500 text-slate-950 animate-pulse' };
    if (fn.state === 'busy') return { text: `EXEC ${fn.activeRequests}/${fn.maxConcurrency}`, tone: 'bg-sky-500 text-white' };
    return { text: `WARM · ${Math.max(0, fn.idleRemainingMs / 1000).toFixed(1)}s`, tone: 'bg-emerald-600 text-white' };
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
    const counts = sqliteEngine.getRowCounts(node.id);
    const totalRows = (counts.users ?? 0) + (counts.orders ?? 0) + (counts.events ?? 0);
    if (node.sqlitePrimary.writeLockMs > 0) {
      const wait = node.sqlitePrimary.waitingLockCount;
      return { text: wait > 0 ? `LOCK (${wait} WAIT)` : `LOCKED · ${totalRows}r`, tone: 'bg-amber-500 text-slate-950' };
    }
    const pendingWal = node.sqlitePrimary.walFrames.filter((f) => !f.checkpointed).length;
    return { text: `${node.sqlitePrimary.journalMode} · W:${pendingWal} · ${totalRows}r`, tone: 'bg-sky-700 text-white' };
  }
  if (node.sqliteReplica) {
    const counts = sqliteEngine.getRowCounts(node.id);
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
  snapshot,
  mode,
  nodes,
  links,
  packets,
  popups,
  incidents,
  challengeState,
  completedChallenges,
  selectedNodeId,
  selectedLinkId,
  activeScenario,
  onSelectNode,
  onSelectLink,
  onMoveNode,
  onNodeMoveStart,
  onDropNewNode,
  onRemoveNode,
  onAddLink,
  onRemoveLink,
  onClearCanvas,
  onClearIncidents,
  onQuickFire,
  onSelectChallenge,
  onStartChallengeWave,
  onStopChallengeWave,
  onJumpToMode,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const nodesRef = useRef<SpriteNode[]>(nodes);
  nodesRef.current = nodes;
  const userMovedCameraRef = useRef<boolean>(false);
  const [view, setView] = useState({ panX: 0, panY: 0, zoom: 0.85 });
  const [panning, setPanning] = useState<{ startX: number; startY: number; origPanX: number; origPanY: number } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [wiringFrom, setWiringFrom] = useState<{ nodeId: string; port: PortName } | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [darkField, setDarkField] = useState<boolean>(false);
  const [showWires, setShowWires] = useState<boolean>(true);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapGrid, setSnapGrid] = useState<boolean>(true);
  const [showScenarioGuide, setShowScenarioGuide] = useState<boolean>(true);
  const [showIncidentsDrawer, setShowIncidentsDrawer] = useState<boolean>(false);
  const [hoveredLinkId, setHoveredLinkId] = useState<string | null>(null);

  const fitView = (forceResetUserFlag = false) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;

    if (forceResetUserFlag) userMovedCameraRef.current = false;

    const currentNodes = nodesRef.current;
    if (currentNodes.length === 0) {
      setView({ panX: 0, panY: 0, zoom: 0.9 });
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of currentNodes) {
      minX = Math.min(minX, n.x - 95);
      maxX = Math.max(maxX, n.x + 120);
      minY = Math.min(minY, n.y - 84);
      maxY = Math.max(maxY, n.y + 84);
    }

    const topSafe = 24;
    const bottomSafe = rect.width < 580 ? 104 : 68;
    const sideSafe = rect.width < 480 ? 18 : 32;

    const contentW = Math.max(300, maxX - minX);
    const contentH = Math.max(220, maxY - minY);
    const availW = Math.max(180, rect.width - sideSafe * 2);
    const availH = Math.max(140, rect.height - topSafe - bottomSafe);
    const fitZoom = Math.min(1.06, Math.max(0.3, Math.min(availW / contentW, availH / contentH)));
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const panX = Math.round(rect.width / 2 - centerX * fitZoom);
    const panY = Math.round(topSafe + availH / 2 - centerY * fitZoom);
    setView({ panX, panY, zoom: Number(fitZoom.toFixed(2)) });
  };

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWiringFrom(null);
        setShowIncidentsDrawer(false);
        onSelectLink(null);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [onSelectLink]);

  // Modern ResizeObserver: auto-refits smoothly whenever container shrinks/expands (sidebars, Zen, split-screen, rotation!)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!userMovedCameraRef.current) fitView();
      });
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    userMovedCameraRef.current = false;
    const raf = requestAnimationFrame(() => fitView(true));
    return () => cancelAnimationFrame(raf);
  }, [activeScenario, mode, nodes.length === 0]);

  const nodeMap = new Map<string, SpriteNode>();
  for (const n of nodes) nodeMap.set(n.id, n);

  const activeLinkId = selectedLinkId ?? hoveredLinkId;
  const activeLink = activeLinkId ? links.find((l) => l.id === activeLinkId) ?? null : null;
  const activeLinkGuide = activeLink
    ? describeLink(
        activeLink,
        nodeMap.get(activeLink.from)?.label ?? activeLink.from,
        nodeMap.get(activeLink.to)?.label ?? activeLink.to
      )
    : null;

  const scenarioGuide = SCENARIO_GUIDES[activeScenario] ?? SCENARIO_GUIDES.sandbox;
  const wiringFromNode = wiringFrom ? nodeMap.get(wiringFrom.nodeId) ?? null : null;
  const crashCount = incidents.reduce((sum, i) => sum + i.count, 0);

  const clientToWorld = (clientX: number, clientY: number) => {
    const el = stageRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.panX) / view.zoom,
      y: (clientY - rect.top - view.panY) / view.zoom,
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    setPanning({
      startX: e.clientX,
      startY: e.clientY,
      origPanX: view.panX,
      origPanY: view.panY,
    });
  };

  const handleStagePointerMove = (e: React.PointerEvent) => {
    const pt = clientToWorld(e.clientX, e.clientY);
    if (wiringFrom) setCursorWorld(pt);
    if (draggingId) {
      onMoveNode(draggingId, pt.x - dragOffset.dx, pt.y - dragOffset.dy, snapGrid);
    } else if (panning) {
      const dx = e.clientX - panning.startX;
      const dy = e.clientY - panning.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) userMovedCameraRef.current = true;
      setView((v) => ({
        ...v,
        panX: panning.origPanX + dx,
        panY: panning.origPanY + dy,
      }));
    }
  };

  const handleStagePointerUp = () => {
    setDraggingId(null);
    setPanning(null);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    userMovedCameraRef.current = true;
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.09 : 0.91;
    setView((v) => {
      const nextZoom = Math.min(1.6, Math.max(0.5, Number((v.zoom * factor).toFixed(3))));
      const ratio = nextZoom / v.zoom;
      return {
        zoom: nextZoom,
        panX: mx - (mx - v.panX) * ratio,
        panY: my - (my - v.panY) * ratio,
      };
    });
  };

  const handleNodePointerDown = (e: React.PointerEvent, node: SpriteNode) => {
    e.stopPropagation();
    if (wiringFrom && wiringFrom.nodeId !== node.id) {
      onAddLink(wiringFrom.nodeId, node.id, wiringFrom.port);
      setWiringFrom(null);
      return;
    }
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    onSelectNode(node.id);
    onSelectLink(null);
    onNodeMoveStart();
    const pt = clientToWorld(e.clientX, e.clientY);
    setDraggingId(node.id);
    setDragOffset({ dx: pt.x - node.x, dy: pt.y - node.y });
  };

  const handleStartWire = (e: React.PointerEvent, nodeId: string, port: PortName) => {
    e.stopPropagation();
    const pt = clientToWorld(e.clientX, e.clientY);
    setCursorWorld(pt);
    setWiringFrom((prev) => (prev && prev.nodeId === nodeId && prev.port === port ? null : { nodeId, port }));
  };

  const handleCompleteWire = (e: React.PointerEvent, targetId: string) => {
    e.stopPropagation();
    if (wiringFrom && wiringFrom.nodeId !== targetId) {
      onAddLink(wiringFrom.nodeId, targetId, wiringFrom.port);
      setWiringFrom(null);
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
    const pt = clientToWorld(e.clientX, e.clientY);
    const x = snapGrid ? Math.round(pt.x / 24) * 24 : pt.x;
    const y = snapGrid ? Math.round(pt.y / 24) * 24 : pt.y;
    onDropNewNode(kind, x, y);
  };

  return (
    <div className="field-column">
      {/* Challenge HUD in v3 mode, Tutorial Checklist in tutorial_simple, or Scenario Guide Ribbon */}
      {mode === 'v3_challenges' && challengeState ? (
        <ChallengeHud
          challengeState={challengeState}
          completedChallenges={completedChallenges}
          onSelectChallenge={onSelectChallenge}
          onStartWave={onStartChallengeWave}
          onStopWave={onStopChallengeWave}
        />
      ) : activeScenario === 'tutorial_simple' ? (
        <TutorialChecklist
          snapshot={snapshot}
          selectedNodeId={selectedNodeId}
          onJumpToBuilder={() => onJumpToMode('v2_builder')}
          onJumpToChallenges={() => onJumpToMode('v3_challenges')}
          onQuickFire={(t) => onQuickFire(t)}
        />
      ) : (
        showScenarioGuide && (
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
        )
      )}

      <div
        ref={stageRef}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onWheel={handleWheel}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onClick={() => {
          onSelectLink(null);
          setWiringFrom(null);
        }}
        className={`field-stage relative w-full flex-1 overflow-hidden select-none ${
          darkField ? 'field-dark' : 'field-light'
        } ${showGrid ? 'field-grid-on' : ''} ${wiringFrom ? 'cursor-crosshair' : panning ? 'cursor-grabbing' : ''}`}
      >
        {/* Empty Canvas Prompt with 1-Click Starter Templates */}
        {nodes.length === 0 && (
          <div className="empty-canvas-prompt" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            <div className="pixel-heading text-sm mb-1">Blank Backend Field</div>
            <div className="text-xs opacity-75 mb-3">
              Drag any part from the left <b>Backend Parts</b> toolbox, or drop a quick starter:
            </div>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <button
                type="button"
                className="pixel-btn pixel-btn-xs pixel-btn-emerald"
                onClick={() => onDropNewNode('client', 180, 320)}
              >
                + Drop Client App
              </button>
              <button
                type="button"
                className="pixel-btn pixel-btn-xs pixel-btn-sky"
                onClick={() => onJumpToMode('v1_scenarios')}
              >
                Load Full Blueprint
              </button>
            </div>
          </div>
        )}

        {/* Active Wiring Mode Banner */}
        {wiringFromNode && (
          <div className="wiring-banner">
            <Cable size={13} />
            <span>
              Wiring from <b>{wiringFromNode.label}</b> [{wiringFrom!.port.toUpperCase()}] — click any target computer
              to connect, or click blank space to cancel.
            </span>
          </div>
        )}

        {/* Incident Diagnostics Alert Button & Drawer */}
        {incidents.length > 0 && (
          <div className="incident-dock" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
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
          <div className="connection-guide-toast" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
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
                    onSelectLink(null);
                    setHoveredLinkId(null);
                  }}
                >
                  <Scissors size={11} /> Cut (Del)
                </button>
                {selectedLinkId && (
                  <button type="button" className="guide-close-btn" onClick={() => onSelectLink(null)}>
                    <X size={11} />
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] leading-snug mb-0.5">{activeLinkGuide.plainEnglish}</p>
            <div className="text-[10px] opacity-75">
              <b>Traffic:</b> {activeLinkGuide.packetTypes}
            </div>
          </div>
        )}

        {/* ==================== PANNABLE & ZOOMABLE WORLD ==================== */}
        <div
          className="field-world"
          style={{
            transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})`,
          }}
        >
          {/* SVG Curved Bézier Wires & Packets Layer */}
          <svg
            width={1200}
            height={700}
            style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}
          >
            <defs>
              <marker id="arrow-wire" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
              </marker>
            </defs>

            {/* Live Preview Wire while connecting OUT -> IN */}
            {wiringFromNode && wiringFrom && (
              <path
                d={`M ${wiringFromNode.x + 59} ${wiringFromNode.y + getPortOffsetY(wiringFromNode, wiringFrom.port)} C ${
                  wiringFromNode.x + 120
                } ${wiringFromNode.y + getPortOffsetY(wiringFromNode, wiringFrom.port)}, ${cursorWorld.x - 60} ${
                  cursorWorld.y
                }, ${cursorWorld.x} ${cursorWorld.y}`}
                fill="none"
                stroke="#10b981"
                strokeWidth={3}
                strokeDasharray="6 5"
              />
            )}

            {/* Curved Connection Wires */}
            {showWires &&
              links.map((link) => {
                const from = nodeMap.get(link.from);
                const to = nodeMap.get(link.to);
                if (!from || !to) return null;

                const isPartitionedWal = link.kind === 'wal' && to.sqliteReplica?.partitioned;
                const isHighlighted = activeLinkId === link.id;
                const x1 = from.x + 59;
                const y1 = from.y + getPortOffsetY(from, link.fromPort);
                const x2 = to.x - 59;
                const y2 = to.y;
                const dx = Math.max(46, Math.abs(x2 - x1) * 0.42);
                const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                const mid = cubicBezierPoint(0.5, x1, y1, x1 + dx, y1, x2 - dx, y2, x2, y2);

                return (
                  <g key={link.id}>
                    <path
                      d={d}
                      fill="none"
                      stroke={isHighlighted ? '#0ea5e9' : isPartitionedWal ? '#ef4444' : LINK_COLORS[link.kind]}
                      strokeWidth={isHighlighted ? 4.2 : isPartitionedWal ? 3 : 2.2}
                      strokeDasharray={isPartitionedWal ? '5 7' : link.dashed ? '6 5' : undefined}
                      strokeOpacity={isHighlighted ? 0.98 : darkField ? 0.65 : 0.55}
                      markerEnd="url(#arrow-wire)"
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={16}
                      style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                      onMouseEnter={() => setHoveredLinkId(link.id)}
                      onMouseLeave={() => setHoveredLinkId((prev) => (prev === link.id ? null : prev))}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectLink(selectedLinkId === link.id ? null : link.id);
                      }}
                    />
                    {link.label && (
                      <g
                        transform={`translate(${mid.x}, ${mid.y})`}
                        style={{ pointerEvents: 'auto', cursor: 'pointer' }}
                        onMouseEnter={() => setHoveredLinkId(link.id)}
                        onMouseLeave={() => setHoveredLinkId((prev) => (prev === link.id ? null : prev))}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectLink(selectedLinkId === link.id ? null : link.id);
                        }}
                      >
                        <rect
                          x={-link.label.length * 3.3 - 7}
                          y={-9.5}
                          width={link.label.length * 6.6 + 14}
                          height={18}
                          rx={9}
                          fill={isHighlighted ? '#4f46e5' : darkField ? '#1e293b' : '#ffffff'}
                          stroke={isHighlighted ? '#4338ca' : isPartitionedWal ? '#e11d48' : darkField ? '#475569' : '#cbd5e1'}
                          strokeWidth={isHighlighted ? 1.5 : 1}
                        />
                        <text
                          textAnchor="middle"
                          y={3}
                          fontSize={9}
                          fontFamily="'Plus Jakarta Sans', sans-serif"
                          fontWeight={700}
                          fill={isHighlighted ? '#ffffff' : isPartitionedWal ? '#e11d48' : darkField ? '#cbd5e1' : '#475569'}
                        >
                          {isPartitionedWal ? '✕ Partitioned' : link.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

            {/* Animated Pixel Data Packets riding the exact Bézier curves */}
            {packets.map((pkt) => {
              const from = nodeMap.get(pkt.fromId);
              const to = nodeMap.get(pkt.toId);
              if (!from || !to) return null;

              let pos: { x: number; y: number };
              if (pkt.isReturning) {
                const x1 = from.x - 55;
                const y1 = from.y;
                const x2 = to.x + 55;
                const y2 = to.y;
                const dx = Math.max(46, Math.abs(x2 - x1) * 0.42);
                pos = cubicBezierPoint(pkt.progress, x1, y1, x1 - dx, y1, x2 + dx, y2, x2, y2);
              } else {
                const matchLink = links.find((l) => l.from === pkt.fromId && l.to === pkt.toId);
                const x1 = from.x + 59;
                const y1 = from.y + getPortOffsetY(from, matchLink?.fromPort);
                const x2 = to.x - 59;
                const y2 = to.y;
                const dx = Math.max(46, Math.abs(x2 - x1) * 0.42);
                pos = cubicBezierPoint(pkt.progress, x1, y1, x1 + dx, y1, x2 - dx, y2, x2, y2);
              }

              const colors = PACKET_COLORS[pkt.kind];
              const w = Math.max(44, pkt.label.length * 6.1 + 10);

              return (
                <g key={pkt.id} transform={`translate(${pos.x}, ${pos.y})`} style={{ pointerEvents: 'none' }}>
                  <rect x={-w / 2} y={-9} width={w} height={19} rx={9} fill={colors.bg} stroke="#ffffff" strokeWidth={1.6} />
                  <text
                    textAnchor="middle"
                    y={3.5}
                    fontSize={8.8}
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

          {/* Interactive Computer Sprites */}
          {nodes.map((node) => {
            const isSelected = node.id === selectedNodeId;
            const badge = getNodeStatusBadge(node);
            const guide = SPRITE_GUIDES[node.kind];
            const isWireTarget = Boolean(wiringFrom && wiringFrom.nodeId !== node.id);
            const outPorts = getOutputPorts(node.kind);

            return (
              <div
                key={node.id}
                onPointerDown={(e) => handleNodePointerDown(e, node)}
                onClick={(e) => e.stopPropagation()}
                title={`${node.label}: ${guide.summary}`}
                style={{
                  left: `${node.x}px`,
                  top: `${node.y}px`,
                  transform: 'translate(-50%, -50%)',
                }}
                className={`sprite-card ${isSelected ? 'sprite-selected' : ''} ${
                  node.activityFlashMs > 0 ? 'sprite-flash' : ''
                } ${node.errorFlashMs > 0 ? 'sprite-error' : ''} ${!node.enabled ? 'sprite-offline' : ''} ${
                  isWireTarget ? 'sprite-wire-target' : ''
                }`}
              >
                {isSelected && (
                  <button
                    type="button"
                    className="sprite-delete-btn"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveNode(node.id);
                    }}
                    title={`Delete ${node.label} (Del)`}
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
                    title={`IN port (${node.label})`}
                  />
                )}

                {/* Explicit Typed Right OUT Ports */}
                {outPorts.map((port) => {
                  const isActivePort = wiringFrom?.nodeId === node.id && wiringFrom.port === port.name;
                  return (
                    <button
                      key={port.name}
                      type="button"
                      style={{ top: `${port.yOffsetPct}%`, backgroundColor: port.color }}
                      className={`port-dot port-out ${port.label ? 'port-labeled' : ''} ${isActivePort ? 'port-active' : ''}`}
                      onPointerDown={(e) => handleStartWire(e, node.id, port.name)}
                      onClick={(e) => e.stopPropagation()}
                      title={`${port.label || 'OUT'} port (${node.label}) — click or drag to wire`}
                    >
                      {port.label && <span className="port-tag">{port.label}</span>}
                    </button>
                  );
                })}

                <div className={`sprite-status-pill ${badge.tone}`}>{badge.text}</div>
                <div className="sprite-art-box">
                  <PixelComputerSprite node={node} size={56} />
                </div>
                <div className="sprite-nameplate">
                  <div className="sprite-title">{node.label}</div>
                  <div className="sprite-subtitle">{node.subtitle}</div>
                </div>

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
                      style={{ width: `${Math.max(2, (node.serverless.idleRemainingMs / node.serverless.idleTimeoutMs) * 100)}%` }}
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

          {/* Floating Pixel Juice Popups */}
          {popups.map((pop) => {
            const pct = pop.ageMs / pop.maxAgeMs;
            return (
              <div
                key={pop.id}
                className={`floating-popup popup-${pop.tone}`}
                style={{
                  left: `${pop.x}px`,
                  top: `${pop.y - pct * 32}px`,
                  opacity: Math.max(0, 1 - pct * 1.1),
                }}
              >
                {pop.text}
              </div>
            );
          })}
        </div>

        {/* Bottom Dock */}
        <div className="field-bottom-dock" onPointerDown={(e) => e.stopPropagation()}>
          <div className="field-floating-bar">
            {(mode === 'v2_builder' || mode === 'v3_challenges') && (
              <button type="button" className="pixel-btn pixel-btn-sm pixel-btn-red" onClick={onClearCanvas} title="Clear field">
                <Eraser size={12} />
                <span>Clear</span>
              </button>
            )}
            <button
              type="button"
              className={`pixel-btn pixel-btn-sm ${snapGrid ? 'pixel-btn-sky' : ''}`}
              onClick={() => setSnapGrid((v) => !v)}
              title="Toggle 24px Snap-to-Grid"
            >
              <Magnet size={12} />
              <span className="dock-label">Snap</span>
            </button>
            <div className="zoom-group">
              <button
                type="button"
                className="speed-btn"
                onClick={() => {
                  userMovedCameraRef.current = true;
                  setView((v) => ({ ...v, zoom: Math.max(0.35, Number((v.zoom - 0.12).toFixed(2))) }));
                }}
                title="Zoom Out"
              >
                <ZoomOut size={12} />
              </button>
              <button type="button" className="speed-btn" onClick={() => fitView(true)} title="Fit All Computers">
                <Maximize2 size={11} /> {Math.round(view.zoom * 100)}%
              </button>
              <button
                type="button"
                className="speed-btn"
                onClick={() => {
                  userMovedCameraRef.current = true;
                  setView((v) => ({ ...v, zoom: Math.min(1.6, Number((v.zoom + 0.12).toFixed(2))) }));
                }}
                title="Zoom In"
              >
                <ZoomIn size={12} />
              </button>
            </div>
            {mode !== 'v3_challenges' && (
              <button
                type="button"
                className={`pixel-btn pixel-btn-sm ${showScenarioGuide ? 'pixel-btn-sky' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowScenarioGuide((v) => !v);
                }}
                title="Toggle Guide Ribbon"
              >
                <BookOpen size={12} />
                <span className="dock-label">Guide</span>
              </button>
            )}
            <button type="button" className="pixel-btn pixel-btn-sm" onClick={() => setShowWires((v) => !v)} title="Toggle Wires">
              <GitBranch size={12} />
              <span className="dock-label">{showWires ? 'Wires' : 'Hide'}</span>
            </button>
            <button type="button" className="pixel-btn pixel-btn-sm" onClick={() => setShowGrid((v) => !v)}>
              <Grid size={12} />
            </button>
            <button type="button" className="pixel-btn pixel-btn-sm" onClick={() => setDarkField((v) => !v)}>
              {darkField ? <Sun size={12} /> : <Moon size={12} />}
            </button>
          </div>

          <div className="field-quick-launch">
            <span className="quick-launch-label">
              <Sparkles size={12} /> SEND:
            </span>
            <button
              type="button"
              className="pixel-btn pixel-btn-sky pixel-btn-sm"
              onClick={() => onQuickFire('read')}
              title="Read data (GET request)"
            >
              Read
            </button>
            <button
              type="button"
              className="pixel-btn pixel-btn-amber pixel-btn-sm"
              onClick={() => onQuickFire('write')}
              title="Save new data (POST request)"
            >
              Save
            </button>
            <button
              type="button"
              className="pixel-btn pixel-btn-violet pixel-btn-sm"
              onClick={() => onQuickFire('async')}
              title="Start a background task (Async Job)"
            >
              Job
            </button>
            <button
              type="button"
              className="pixel-btn pixel-btn-emerald pixel-btn-sm"
              onClick={() => onQuickFire('blob')}
              title="Upload a large media file"
            >
              Upload
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
