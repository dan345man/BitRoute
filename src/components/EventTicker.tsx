import React, { useState } from 'react';
import type { SimulationSnapshot, TraceEvent } from '../types/simulation';
import { ChevronDown, ChevronUp, Terminal } from 'lucide-react';

interface EventTickerProps {
  snapshot: SimulationSnapshot;
  onSelectNode: (nodeId: string) => void;
}

function formatSimTime(ms: number): string {
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = (totalSec % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${secs}`;
}

export const EventTicker: React.FC<EventTickerProps> = ({ snapshot, onSelectNode }) => {
  const [expanded, setExpanded] = useState(true);
  const [filter, setFilter] = useState<'all' | 'sql' | 'issues'>('all');

  const filtered = snapshot.events.filter((ev: TraceEvent) => {
    if (filter === 'sql') return ev.level === 'sql';
    if (filter === 'issues') return ev.level === 'warn' || ev.level === 'error';
    return true;
  });

  return (
    <section className={`ticker-panel ${expanded ? 'ticker-open' : 'ticker-collapsed'}`}>
      <div className="ticker-header">
        <div className="flex items-center gap-2">
          <Terminal size={13} />
          <span className="pixel-heading text-[11px]">LIVE BACKEND TRACE LOG</span>
          <span className="text-[11px] opacity-70">
            · OK: <b className="text-emerald-600">{snapshot.stats.okResponses}</b> · 429:{' '}
            <b className="text-red-600">{snapshot.stats.rateLimited}</b> · Cold Starts:{' '}
            <b className="text-amber-600">{snapshot.stats.coldStarts}</b> · WAL Syncs:{' '}
            <b className="text-sky-600">{snapshot.stats.walFramesSynced}</b>
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {(['all', 'sql', 'issues'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-2 py-0.5 text-[10px] font-bold border border-slate-900 uppercase ${
                filter === f ? 'bg-slate-900 text-white' : 'bg-white text-slate-800'
              }`}
            >
              {f}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="pixel-btn pixel-btn-xs"
            title={expanded ? 'Collapse log' : 'Expand log'}
          >
            {expanded ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="ticker-body">
          {filtered.slice(0, 35).map((ev) => (
            <div
              key={ev.id}
              onClick={() => {
                if (ev.nodeId !== 'system') onSelectNode(ev.nodeId);
              }}
              className={`trace-row trace-${ev.level}`}
            >
              <span className="trace-time">[{formatSimTime(ev.timestamp)}]</span>
              <span className="trace-node">{ev.nodeLabel}</span>
              <span className="trace-msg">{ev.message}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
