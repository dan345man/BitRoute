import React, { useState } from 'react';
import type { AppMode, ScenarioPreset, SimulationSnapshot } from '../types/simulation';
import { Play, Pause, RotateCcw, Zap, Save, Cpu, Database, Server, DollarSign, Layers, Wrench } from 'lucide-react';

interface TopBarProps {
  snapshot: SimulationSnapshot;
  scenarios: ScenarioPreset[];
  saveNotice: string | null;
  onSetMode: (mode: AppMode) => void;
  onToggleRun: () => void;
  onSetSpeed: (speed: number) => void;
  onSelectScenario: (id: string) => void;
  onBurst: () => void;
  onReset: () => void;
  onSaveLayout: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  snapshot,
  scenarios,
  saveNotice,
  onSetMode,
  onToggleRun,
  onSetSpeed,
  onSelectScenario,
  onBurst,
  onReset,
  onSaveLayout,
}) => {
  const [showCostBreakdown, setShowCostBreakdown] = useState(false);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand-badge">
          <Cpu size={16} />
          <div>
            <div className="pixel-heading text-xs leading-none">LSSLSI</div>
            <div className="text-[10px] opacity-75 leading-tight">Backend Builder</div>
          </div>
        </div>

        {/* v1 Classic Scenarios vs v2 Blank Builder Mode Switcher */}
        <div className="mode-switcher">
          <button
            type="button"
            className={`mode-btn ${snapshot.mode === 'v1_scenarios' ? 'mode-active' : ''}`}
            onClick={() => onSetMode('v1_scenarios')}
            title="v1 Classic Scenarios (now also editable with toolbox & wiring!)"
          >
            <Layers size={12} />
            <span>v1 Scenarios</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${snapshot.mode === 'v2_builder' ? 'mode-active-v2' : ''}`}
            onClick={() => onSetMode('v2_builder')}
            title="v2 Blank Canvas: build & wire your own backend from scratch"
          >
            <Wrench size={12} />
            <span>v2 Blank Builder</span>
          </button>
        </div>

        {/* Scenario Dropdown (shown in v1 mode) */}
        {snapshot.mode === 'v1_scenarios' && (
          <div className="scenario-picker">
            <select
              id="scenario-select"
              value={snapshot.activeScenario}
              onChange={(e) => onSelectScenario(e.target.value)}
              className="pixel-select"
            >
              {scenarios.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  [{sc.badge}] {sc.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="topbar-right">
        {/* Live Cloud Cost Meter */}
        <div className="relative">
          <button
            type="button"
            className="cost-meter-pill"
            onClick={() => setShowCostBreakdown((v) => !v)}
            title="Click for per-part monthly cloud cost breakdown"
          >
            <DollarSign size={12} />
            <span>${snapshot.cloudCost.totalMonthlyUsd.toFixed(2)}/mo</span>
          </button>

          {showCostBreakdown && (
            <div className="cost-popover">
              <div className="flex items-center justify-between mb-2">
                <span className="pixel-heading text-[10px]">EST. CLOUD BILL / MONTH</span>
                <button type="button" className="pixel-btn pixel-btn-xs" onClick={() => setShowCostBreakdown(false)}>
                  ×
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 mb-2 text-[11px]">
                <div className="stat-mini-card">
                  <div className="text-[9px] opacity-65">FIXED BASE</div>
                  <div className="font-bold">${snapshot.cloudCost.fixedMonthlyUsd.toFixed(2)}</div>
                </div>
                <div className="stat-mini-card">
                  <div className="text-[9px] opacity-65">LIVE USAGE</div>
                  <div className="font-bold text-emerald-700">${snapshot.cloudCost.usageMonthlyUsd.toFixed(2)}</div>
                </div>
              </div>
              <div className="space-y-1 max-h-48 overflow-auto">
                {snapshot.cloudCost.items.map((item) => (
                  <div key={item.nodeId} className="flex items-center justify-between text-[10.5px] py-0.5 border-b border-slate-200">
                    <div>
                      <div className="font-bold">{item.label}</div>
                      <div className="text-[9px] opacity-65">{item.note}</div>
                    </div>
                    <div className="font-bold">${item.totalUsd.toFixed(2)}</div>
                  </div>
                ))}
                {snapshot.cloudCost.items.length === 0 && (
                  <div className="text-[11px] opacity-65 italic">No billable services active yet ($0/mo).</div>
                )}
              </div>
              <div className="text-[9.5px] opacity-70 mt-2 leading-snug">
                Tip: Sleeping Serverless workers cost $0 fixed, while Always-On Servers bill $28–$112/mo even when idle.
              </div>
            </div>
          )}
        </div>

        {/* Status Pills */}
        <div className="hidden xl:flex items-center gap-1.5">
          <span className={`status-pill ${snapshot.sqliteReady ? 'pill-ok' : 'pill-warn'}`}>
            <Database size={11} /> {snapshot.sqliteReady ? 'SQLite' : 'DB...'}
          </span>
          <span className={`status-pill ${snapshot.expressOnline ? 'pill-ok' : 'pill-muted'}`}>
            <Server size={11} /> {snapshot.expressOnline ? 'Express' : 'Local'}
          </span>
        </div>

        {/* Playback & Speed */}
        <button
          type="button"
          className={`pixel-btn pixel-btn-sm ${snapshot.running ? 'pixel-btn-amber' : 'pixel-btn-emerald'}`}
          onClick={onToggleRun}
        >
          {snapshot.running ? <Pause size={13} /> : <Play size={13} />}
          <span>{snapshot.running ? 'Pause' : 'Play'}</span>
        </button>

        <div className="speed-group">
          {[0.5, 1, 2].map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => onSetSpeed(sp)}
              className={`speed-btn ${snapshot.speed === sp ? 'speed-active' : ''}`}
            >
              {sp}x
            </button>
          ))}
        </div>

        <button type="button" className="pixel-btn pixel-btn-sm pixel-btn-red" onClick={onBurst} title="Send 8 mixed requests">
          <Zap size={13} />
          <span>Burst</span>
        </button>

        <button
          type="button"
          className="pixel-btn pixel-btn-sm"
          onClick={onSaveLayout}
          title="Save layout positions"
        >
          <Save size={13} />
          <span>{saveNotice ?? 'Save'}</span>
        </button>

        <button type="button" className="pixel-btn pixel-btn-sm" onClick={onReset} title="Reset current mode & SQLite DBs">
          <RotateCcw size={13} />
        </button>
      </div>
    </header>
  );
};
