import React, { memo } from 'react';
import type { NodeKind, SpriteNode } from '../types/simulation';

interface PixelSpriteProps {
  node?: SpriteNode;
  kind?: NodeKind;
  size?: number;
}

/**
 * Hand-crafted crisp 20x20 pixel-art hardware sprites for all 15 backend building blocks.
 */
export const PixelComputerSprite: React.FC<PixelSpriteProps> = memo(({ node, kind, size = 60 }) => {
  const k = node?.kind ?? kind ?? 'client';
  const active = (node?.activityFlashMs ?? 0) > 0;
  const errored = (node?.errorFlashMs ?? 0) > 0;
  const offline = node ? !node.enabled : false;
  const screenTint = offline ? '#475569' : errored ? '#ef4444' : active ? '#38bdf8' : undefined;

  if (k === 'client') {
    const scr = screenTint ?? '#0ea5e9';
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="3" y="17" width="14" height="2" fill="rgba(15,23,42,0.22)" />
        <rect x="3" y="2" width="14" height="10" fill="#1e293b" />
        <rect x="4" y="3" width="12" height="8" fill="#e2e8f0" />
        <rect x="5" y="4" width="10" height="6" fill="#0f172a" />
        <rect x="6" y="5" width="4" height="1" fill={scr} />
        <rect x="6" y="7" width="6" height="1" fill={active ? '#4ade80' : '#38bdf8'} />
        <rect x="11" y="5" width="2" height="1" fill="#facc15" />
        <rect x="14" y="10" width="1" height="1" fill={offline ? '#64748b' : '#22c55e'} />
        <rect x="8" y="12" width="4" height="2" fill="#94a3b8" />
        <rect x="2" y="14" width="16" height="3" fill="#1e293b" />
        <rect x="3" y="15" width="14" height="1" fill="#cbd5e1" />
        <rect x="4" y="15" width="2" height="1" fill="#64748b" />
        <rect x="7" y="15" width="5" height="1" fill="#64748b" />
      </svg>
    );
  }

  if (k === 'cron') {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="4" y="17" width="12" height="2" fill="rgba(15,23,42,0.22)" />
        {/* Alarm Bell Tops */}
        <rect x="4" y="2" width="3" height="2" fill="#f59e0b" />
        <rect x="13" y="2" width="3" height="2" fill="#f59e0b" />
        {/* Clock Body */}
        <rect x="3" y="4" width="14" height="13" fill="#1e293b" />
        <rect x="4" y="5" width="12" height="11" fill="#334155" />
        <rect x="5" y="6" width="10" height="9" fill="#0f172a" />
        {/* Clock Hands */}
        <rect x="9" y="7" width="1" height="4" fill="#38bdf8" />
        <rect x="10" y="10" width="3" height="1" fill={active ? '#4ade80' : '#facc15'} />
        <rect x="9" y="10" width="1" height="1" fill="#ffffff" />
        <rect x="6" y="13" width="8" height="1" fill={active ? '#4ade80' : '#475569'} />
      </svg>
    );
  }

  if (k === 'gateway') {
    const blocked = errored || (node?.gateway && node.gateway.tokens < 1);
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="2" y="17" width="16" height="2" fill="rgba(15,23,42,0.22)" />
        <rect x="4" y="2" width="1" height="4" fill="#1e293b" />
        <rect x="4" y="1" width="1" height="1" fill={blocked ? '#ef4444' : '#f59e0b'} />
        <rect x="15" y="2" width="1" height="4" fill="#1e293b" />
        <rect x="15" y="1" width="1" height="1" fill={active ? '#22c55e' : '#38bdf8'} />
        <rect x="2" y="6" width="16" height="11" fill="#1e293b" />
        <rect x="3" y="7" width="14" height="9" fill="#334155" />
        <rect x="3" y="7" width="14" height="2" fill="#475569" />
        <rect x="5" y="10" width="5" height="5" fill="#0f172a" />
        <rect x="6" y="11" width="3" height="2" fill={blocked ? '#ef4444' : '#f59e0b'} />
        <rect x="7" y="13" width="1" height="1" fill={blocked ? '#ef4444' : '#fbbf24'} />
        <rect x="11" y="10" width="2" height="2" fill={offline ? '#64748b' : '#22c55e'} />
        <rect x="14" y="10" width="2" height="2" fill={active ? '#38bdf8' : '#0284c7'} />
        <rect x="11" y="13" width="5" height="2" fill="#0f172a" />
        <rect x="12" y="14" width="1" height="1" fill={blocked ? '#ef4444' : '#4ade80'} />
        <rect x="14" y="14" width="1" height="1" fill="#facc15" />
      </svg>
    );
  }

  if (k === 'auth') {
    const strict = node?.auth?.requireJwt ?? true;
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="3" y="17" width="14" height="2" fill="rgba(15,23,42,0.22)" />
        {/* Security Vault Shield Computer */}
        <rect x="3" y="3" width="14" height="14" fill="#1e293b" />
        <rect x="4" y="4" width="12" height="12" fill={errored ? '#991b1b' : strict ? '#1e3a8a' : '#475569'} />
        <rect x="4" y="4" width="12" height="2" fill={errored ? '#ef4444' : '#3b82f6'} />
        <rect x="5" y="7" width="10" height="7" fill="#0f172a" />
        {/* Pixel Key / Lock */}
        <rect x="8" y="8" width="4" height="1" fill="#facc15" />
        <rect x="7" y="9" width="1" height="2" fill="#facc15" />
        <rect x="12" y="9" width="1" height="2" fill="#facc15" />
        <rect x="7" y="10" width="6" height="3" fill={errored ? '#ef4444' : '#fbbf24'} />
        <rect x="9" y="11" width="2" height="1" fill="#0f172a" />
        <rect x="5" y="15" width="4" height="1" fill="#4ade80" />
      </svg>
    );
  }

  if (k === 'cache') {
    const enabled = node ? node.enabled && node.cache?.enabled : true;
    const fillPct = Math.min(3, node?.cache?.entries.length ?? 2);
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="3" y="17" width="14" height="2" fill="rgba(15,23,42,0.22)" />
        <rect x="3" y="3" width="14" height="14" fill="#1e293b" />
        <rect x="4" y="4" width="12" height="12" fill={enabled ? '#4c1d95' : '#475569'} />
        <rect x="4" y="4" width="12" height="2" fill={enabled ? '#7c3aed' : '#64748b'} />
        <rect x="5" y="7" width="10" height="6" fill="#0f172a" />
        <rect x="10" y="8" width="2" height="1" fill={enabled ? '#facc15' : '#64748b'} />
        <rect x="9" y="9" width="2" height="1" fill={enabled ? '#fde047' : '#64748b'} />
        <rect x="8" y="10" width="4" height="1" fill={enabled ? '#facc15' : '#64748b'} />
        <rect x="10" y="11" width="2" height="1" fill={enabled ? '#eab308' : '#64748b'} />
        <rect x="5" y="14" width="3" height="1" fill={fillPct >= 1 ? '#22d3ee' : '#334155'} />
        <rect x="9" y="14" width="3" height="1" fill={fillPct >= 2 ? '#22d3ee' : '#334155'} />
        <rect x="13" y="14" width="2" height="1" fill={fillPct >= 3 ? '#22d3ee' : '#334155'} />
      </svg>
    );
  }

  if (k === 'router') {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="2" y="17" width="16" height="2" fill="rgba(15,23,42,0.22)" />
        <rect x="2" y="4" width="16" height="13" fill="#1e293b" />
        <rect x="3" y="5" width="14" height="11" fill="#0e7490" />
        <rect x="3" y="5" width="14" height="2" fill="#06b6d4" />
        <rect x="4" y="8" width="12" height="6" fill="#0f172a" />
        {/* 3-Way Method Splitter Arrows */}
        <rect x="5" y="10" width="3" height="2" fill="#e2e8f0" />
        <rect x="8" y="9" width="6" height="1" fill="#38bdf8" />
        <rect x="8" y="11" width="6" height="1" fill="#f59e0b" />
        <rect x="8" y="13" width="6" height="1" fill="#c084fc" />
        <rect x="4" y="15" width="3" height="1" fill="#4ade80" />
      </svg>
    );
  }

  if (k === 'loadbalancer') {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="2" y="17" width="16" height="2" fill="rgba(15,23,42,0.22)" />
        <rect x="2" y="4" width="16" height="13" fill="#1e293b" />
        <rect x="3" y="5" width="14" height="11" fill="#0f766e" />
        <rect x="3" y="5" width="14" height="2" fill="#14b8a6" />
        <rect x="4" y="8" width="12" height="6" fill="#0f172a" />
        <rect x="5" y="10" width="3" height="2" fill="#38bdf8" />
        <rect x="8" y="9" width="2" height="1" fill="#2dd4bf" />
        <rect x="8" y="12" width="2" height="1" fill="#2dd4bf" />
        <rect x="10" y="9" width="4" height="1" fill={active ? '#fde047' : '#22c55e'} />
        <rect x="10" y="12" width="4" height="1" fill={active ? '#fde047' : '#22c55e'} />
        <rect x="4" y="15" width="2" height="1" fill="#4ade80" />
        <rect x="7" y="15" width="2" height="1" fill={active ? '#38bdf8' : '#1e293b'} />
        <rect x="14" y="15" width="2" height="1" fill="#facc15" />
      </svg>
    );
  }

  if (k === 'breaker') {
    const isOpen = node?.breaker?.state === 'open';
    const isHalf = node?.breaker?.state === 'half_open';
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="3" y="17" width="14" height="2" fill="rgba(15,23,42,0.22)" />
        <rect x="3" y="3" width="14" height="14" fill="#1e293b" />
        <rect x="4" y="4" width="12" height="12" fill={isOpen ? '#991b1b' : isHalf ? '#b45309' : '#334155'} />
        <rect x="4" y="4" width="12" height="2" fill={isOpen ? '#ef4444' : isHalf ? '#f59e0b' : '#64748b'} />
        <rect x="5" y="7" width="10" height="7" fill="#0f172a" />
        {/* Breaker Switch Contacts */}
        <rect x="6" y="10" width="2" height="2" fill="#94a3b8" />
        <rect x="12" y="10" width="2" height="2" fill="#94a3b8" />
        {isOpen ? (
          <>
            <rect x="8" y="8" width="2" height="1" fill="#ef4444" />
            <rect x="10" y="7" width="2" height="1" fill="#ef4444" />
          </>
        ) : (
          <rect x="8" y="10" width="4" height="2" fill={isHalf ? '#facc15' : '#4ade80'} />
        )}
        <rect x="6" y="15" width="8" height="1" fill={isOpen ? '#ef4444' : '#4ade80'} />
      </svg>
    );
  }

  if (k === 'serverless') {
    const st = node?.serverless?.state ?? 'warm';
    const bodyColor = offline
      ? '#475569'
      : st === 'sleeping'
      ? '#312e81'
      : st === 'cold_start'
      ? '#b45309'
      : st === 'busy'
      ? '#0369a1'
      : '#15803d';
    const topColor = offline
      ? '#64748b'
      : st === 'sleeping'
      ? '#4338ca'
      : st === 'cold_start'
      ? '#f59e0b'
      : st === 'busy'
      ? '#0ea5e9'
      : '#22c55e';

    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="4" y="17" width="12" height="2" fill="rgba(15,23,42,0.22)" />
        <rect x="4" y="3" width="12" height="14" fill="#1e293b" />
        <rect x="5" y="4" width="10" height="12" fill={bodyColor} />
        <rect x="5" y="4" width="10" height="2" fill={topColor} />
        <rect x="6" y="7" width="8" height="6" fill="#0f172a" />
        {st === 'sleeping' && (
          <>
            <rect x="7" y="8" width="3" height="1" fill="#818cf8" />
            <rect x="8" y="9" width="1" height="1" fill="#818cf8" />
            <rect x="7" y="10" width="3" height="1" fill="#818cf8" />
            <rect x="11" y="9" width="2" height="1" fill="#a5b4fc" />
            <rect x="11" y="11" width="2" height="1" fill="#a5b4fc" />
          </>
        )}
        {st === 'cold_start' && (
          <>
            <rect x="7" y="8" width="6" height="1" fill="#fbbf24" />
            <rect x="8" y="9" width="4" height="1" fill="#f59e0b" />
            <rect x="9" y="10" width="2" height="1" fill="#fef08a" />
            <rect x="7" y="11" width="6" height="1" fill="#fbbf24" />
          </>
        )}
        {(st === 'warm' || st === 'busy') && (
          <>
            <rect x="7" y="8" width="2" height="1" fill="#4ade80" />
            <rect x="8" y="9" width="2" height="1" fill="#4ade80" />
            <rect x="7" y="10" width="2" height="1" fill="#22d3ee" />
            <rect x="9" y="10" width="2" height="1" fill="#4ade80" />
            <rect x="10" y="11" width="2" height="1" fill={st === 'busy' ? '#facc15' : '#4ade80'} />
          </>
        )}
        <rect x="6" y="14" width="4" height="1" fill="#0f172a" />
        <rect x="12" y="14" width="2" height="1" fill={topColor} />
      </svg>
    );
  }

  if (k === 'server') {
    const crashed = (node?.server?.crashedMs ?? 0) > 0;
    const cpu = node?.server?.cpuPct ?? 15;
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="3" y="17" width="14" height="2" fill="rgba(15,23,42,0.22)" />
        {/* Heavy Rack Tower */}
        <rect x="3" y="2" width="14" height="15" fill="#1e293b" />
        <rect x="4" y="3" width="12" height="13" fill={crashed ? '#7f1d1d' : '#1e293b'} />
        {/* 3 Server Blades */}
        <rect x="5" y="4" width="10" height="3" fill={crashed ? '#dc2626' : '#475569'} />
        <rect x="6" y="5" width="4" height="1" fill={crashed ? '#fef08a' : '#4ade80'} />
        <rect x="13" y="5" width="1" height="1" fill="#38bdf8" />
        <rect x="5" y="8" width="10" height="3" fill={crashed ? '#991b1b' : '#334155'} />
        <rect x="6" y="9" width="5" height="1" fill={cpu > 75 ? '#f59e0b' : '#22c55e'} />
        <rect x="13" y="9" width="1" height="1" fill="#facc15" />
        <rect x="5" y="12" width="10" height="3" fill="#0f172a" />
        {/* CPU Bar */}
        <rect x="6" y="13" width={Math.max(1, Math.round((cpu / 100) * 8))} height="1" fill={crashed ? '#ef4444' : cpu > 75 ? '#f97316' : '#38bdf8'} />
        {/* Crash X spark */}
        {crashed && (
          <>
            <rect x="14" y="1" width="2" height="2" fill="#f97316" />
            <rect x="16" y="3" width="2" height="2" fill="#ef4444" />
          </>
        )}
      </svg>
    );
  }

  if (k === 'queue') {
    const pendingCount = node?.queue?.pending.length ?? 2;
    const dlqCount = node?.queue?.dlq.length ?? 0;
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="2" y="17" width="16" height="2" fill="rgba(15,23,42,0.22)" />
        <rect x="2" y="5" width="16" height="12" fill="#1e293b" />
        <rect x="3" y="6" width="14" height="10" fill="#78350f" />
        <rect x="3" y="6" width="14" height="2" fill="#d97706" />
        <rect x="4" y="9" width="12" height="4" fill="#0f172a" />
        <rect x="5" y="10" width="2" height="2" fill={pendingCount >= 1 ? '#fbbf24' : '#334155'} />
        <rect x="8" y="10" width="2" height="2" fill={pendingCount >= 2 ? '#fbbf24' : '#334155'} />
        <rect x="11" y="10" width="2" height="2" fill={pendingCount >= 3 ? '#fbbf24' : '#334155'} />
        <rect x="14" y="10" width="1" height="2" fill={pendingCount >= 4 ? '#f97316' : '#334155'} />
        <rect x="14" y="3" width="3" height="2" fill="#1e293b" />
        <rect x="15" y="3" width="1" height="2" fill={dlqCount > 0 ? '#ef4444' : '#22c55e'} />
        <rect x="4" y="14" width="6" height="1" fill="#fbbf24" />
        <rect x="12" y="14" width="4" height="1" fill={dlqCount > 0 ? '#ef4444' : '#4ade80'} />
      </svg>
    );
  }

  if (k === 'dlq') {
    const count = node?.dlq?.messages.length ?? 0;
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="3" y="17" width="14" height="2" fill="rgba(15,23,42,0.22)" />
        <rect x="3" y="4" width="14" height="13" fill="#1e293b" />
        <rect x="4" y="5" width="12" height="11" fill="#881337" />
        <rect x="4" y="5" width="12" height="2" fill="#e11d48" />
        <rect x="5" y="8" width="10" height="6" fill="#0f172a" />
        {/* Pixel Skull / Warning X */}
        <rect x="8" y="9" width="4" height="3" fill={count > 0 ? '#fda4af' : '#94a3b8'} />
        <rect x="9" y="10" width="1" height="1" fill="#0f172a" />
        <rect x="11" y="10" width="1" height="1" fill="#0f172a" />
        <rect x="9" y="12" width="2" height="1" fill={count > 0 ? '#ef4444' : '#64748b'} />
        <rect x="5" y="15" width="10" height="1" fill={count > 0 ? '#f43f5e' : '#334155'} />
      </svg>
    );
  }

  if (k === 'sqlite_primary') {
    const locked = (node?.sqlitePrimary?.writeLockMs ?? 0) > 0;
    const walPending = node?.sqlitePrimary?.walFrames.filter((f) => !f.checkpointed).length ?? 1;
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="3" y="17" width="14" height="2" fill="rgba(15,23,42,0.22)" />
        <rect x="3" y="2" width="14" height="15" fill="#1e293b" />
        <rect x="4" y="3" width="12" height="3" fill="#0284c7" />
        <rect x="5" y="4" width="8" height="1" fill="#7dd3fc" />
        <rect x="4" y="7" width="12" height="3" fill="#0369a1" />
        <rect x="5" y="8" width="6" height="1" fill="#38bdf8" />
        <rect x="13" y="8" width="2" height="1" fill={active ? '#4ade80' : '#0ea5e9'} />
        <rect x="4" y="11" width="12" height="5" fill="#0f172a" />
        <rect x="5" y="12" width="2" height="2" fill={walPending >= 1 ? '#facc15' : '#1e3a5f'} />
        <rect x="8" y="12" width="2" height="2" fill={walPending >= 2 ? '#facc15' : '#1e3a5f'} />
        <rect x="11" y="12" width="2" height="2" fill={walPending >= 3 ? '#fb923c' : '#1e3a5f'} />
        <rect x="14" y="12" width="1" height="2" fill={walPending >= 4 ? '#ef4444' : '#1e3a5f'} />
        <rect x="5" y="15" width="10" height="1" fill="#38bdf8" />
        {locked && (
          <>
            <rect x="13" y="1" width="5" height="6" fill="#1e293b" />
            <rect x="14" y="1" width="3" height="2" fill="#fde047" />
            <rect x="15" y="2" width="1" height="1" fill="#1e293b" />
            <rect x="14" y="3" width="3" height="3" fill="#f59e0b" />
          </>
        )}
      </svg>
    );
  }

  if (k === 'blob') {
    return (
      <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
        <rect x="3" y="17" width="14" height="2" fill="rgba(15,23,42,0.22)" />
        {/* Bucket / Object Vault */}
        <rect x="3" y="4" width="14" height="13" fill="#1e293b" />
        <rect x="4" y="5" width="12" height="11" fill="#3f6212" />
        <rect x="4" y="5" width="12" height="2" fill="#84cc16" />
        <rect x="5" y="8" width="10" height="6" fill="#0f172a" />
        {/* File blocks */}
        <rect x="6" y="9" width="3" height="4" fill="#bef264" />
        <rect x="10" y="10" width="4" height="3" fill="#38bdf8" />
        <rect x="5" y="15" width="10" height="1" fill="#a3e635" />
      </svg>
    );
  }

  // sqlite_replica
  const partitioned = node?.sqliteReplica?.partitioned ?? false;
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" shapeRendering="crispEdges">
      <rect x="3" y="17" width="14" height="2" fill="rgba(15,23,42,0.22)" />
      <rect x="13" y="1" width="3" height="1" fill={partitioned ? '#ef4444' : '#2dd4bf'} />
      <rect x="14" y="2" width="1" height="3" fill="#1e293b" />
      <rect x="3" y="5" width="14" height="12" fill="#1e293b" />
      <rect x="4" y="6" width="12" height="10" fill={partitioned ? '#7f1d1d' : '#115e59'} />
      <rect x="4" y="6" width="12" height="2" fill={partitioned ? '#dc2626' : '#14b8a6'} />
      <rect x="5" y="9" width="10" height="4" fill="#0f172a" />
      {partitioned ? (
        <>
          <rect x="7" y="10" width="1" height="1" fill="#f87171" />
          <rect x="9" y="10" width="1" height="1" fill="#f87171" />
          <rect x="8" y="11" width="1" height="1" fill="#f87171" />
          <rect x="11" y="10" width="3" height="2" fill="#ef4444" />
        </>
      ) : (
        <>
          <rect x="6" y="10" width="5" height="1" fill="#5eead4" />
          <rect x="6" y="12" width="7" height="1" fill={active ? '#fde047' : '#2dd4bf'} />
        </>
      )}
      <rect x="5" y="14" width="3" height="1" fill={partitioned ? '#ef4444' : '#4ade80'} />
      <rect x="10" y="14" width="5" height="1" fill="#0f172a" />
    </svg>
  );
});
