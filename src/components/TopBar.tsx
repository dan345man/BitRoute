import React, { useState } from 'react';
import type { AppMode, ScenarioPreset, SimulationSnapshot } from '../types/simulation';
import {
  Play,
  Pause,
  RotateCcw,
  Zap,
  Save,
  Home,
  Cpu,
  DollarSign,
  Layers,
  Wrench,
  Trophy,
  Undo2,
  Redo2,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Boxes,
  SlidersHorizontal,
  HelpCircle,
  MoreHorizontal,
} from 'lucide-react';

interface TopBarProps {
  snapshot: SimulationSnapshot;
  scenarios: ScenarioPreset[];
  saveCount: number;
  sfxEnabled: boolean;
  zenMode: boolean;
  onGoHome: () => void;
  onToggleMobileParts: () => void;
  onToggleMobileInspector: () => void;
  onSetMode: (mode: AppMode) => void;
  onToggleRun: () => void;
  onSetSpeed: (speed: number) => void;
  onSelectScenario: (id: string) => void;
  onBurst: () => void;
  onReset: () => void;
  onOpenSaveManager: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleSfx: () => void;
  onToggleZen: () => void;
  onOpenShortcuts: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  snapshot,
  scenarios,
  saveCount,
  sfxEnabled,
  zenMode,
  onGoHome,
  onToggleMobileParts,
  onToggleMobileInspector,
  onSetMode,
  onToggleRun,
  onSetSpeed,
  onSelectScenario,
  onBurst,
  onReset,
  onOpenSaveManager,
  onUndo,
  onRedo,
  onToggleSfx,
  onToggleZen,
  onOpenShortcuts,
}) => {
  const [showCostBreakdown, setShowCostBreakdown] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="brand-badge cursor-pointer" onClick={onGoHome} title="Back to Home" aria-label="Home">
          <Home size={14} />
          <Cpu size={14} className="hide-xs" />
          <span className="pixel-heading text-xs hide-sm">Home</span>
        </button>

        {/* Mobile/Tablet Drawer Triggers */}
        <button
          type="button"
          className="pixel-btn pixel-btn-xs pixel-btn-sky mobile-only-btn"
          onClick={onToggleMobileParts}
          title="Open Backend Parts"
        >
          <Boxes size={12} />
          <span>Parts</span>
        </button>
        <button
          type="button"
          className="pixel-btn pixel-btn-xs mobile-only-btn"
          onClick={onToggleMobileInspector}
          title="Inspect Selected Part"
        >
          <SlidersHorizontal size={12} />
          <span className="hide-xs">Inspect</span>
        </button>

        {/* Clean 3-Mode Switcher: Lab | Builder | Challenges */}
        <div className="mode-switcher">
          <button
            type="button"
            className={`mode-btn ${snapshot.mode === 'v1_scenarios' ? 'mode-active' : ''}`}
            onClick={() => onSetMode('v1_scenarios')}
            title="Lab: Explore ready-made backend demos (editable)"
          >
            <Layers size={11} />
            <span>Lab</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${snapshot.mode === 'v2_builder' ? 'mode-active-v2' : ''}`}
            onClick={() => onSetMode('v2_builder')}
            title="Builder: Build your own backend from a blank canvas"
          >
            <Wrench size={11} />
            <span>Builder</span>
          </button>
          <button
            type="button"
            className={`mode-btn ${snapshot.mode === 'v3_challenges' ? 'mode-active-v3' : ''}`}
            onClick={() => onSetMode('v3_challenges')}
            title="Challenges: 6 backend missions with goals & stars"
          >
            <Trophy size={11} />
            <span className="hide-xs">Challenges</span>
          </button>
        </div>

        {snapshot.mode === 'v1_scenarios' && (
          <select
            id="scenario-select"
            value={snapshot.activeScenario}
            onChange={(e) => onSelectScenario(e.target.value)}
            className="pixel-select topbar-scenario-select"
            aria-label="Choose Lab Demo"
          >
            {scenarios.map((sc) => (
              <option key={sc.id} value={sc.id}>
                [{sc.badge}] {sc.name}
              </option>
            ))}
          </select>
        )}

        {/* Undo / Redo (wide screens inline; narrow screens in More menu) */}
        <div className="topbar-wide-only items-center gap-1">
          <button
            type="button"
            className="pixel-btn pixel-btn-xs"
            onClick={onUndo}
            disabled={!snapshot.canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 size={12} />
          </button>
          <button
            type="button"
            className="pixel-btn pixel-btn-xs"
            onClick={onRedo}
            disabled={!snapshot.canRedo}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
          >
            <Redo2 size={12} />
          </button>
        </div>
      </div>

      <div className="topbar-right">
        {/* Live Cloud Cost Meter (inline >= 540px; also shown inside More popover on narrow phones) */}
        <div className="relative hide-cost-xs">
          <button
            type="button"
            className="cost-meter-pill"
            onClick={() => {
              setShowMoreMenu(false);
              setShowCostBreakdown((v) => !v);
            }}
            title="Click for itemized monthly cloud bill"
          >
            <DollarSign size={12} />
            <span>${snapshot.cloudCost.totalMonthlyUsd.toFixed(0)}/mo</span>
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
                  <div className="text-[11px] opacity-65 italic">No billable services active ($0/mo).</div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Play / Pause */}
        <button
          type="button"
          className={`pixel-btn pixel-btn-sm ${snapshot.running ? 'pixel-btn-amber' : 'pixel-btn-emerald'}`}
          onClick={onToggleRun}
          title="Play / Pause (Space)"
          aria-label={snapshot.running ? 'Pause Simulation' : 'Play Simulation'}
        >
          {snapshot.running ? <Pause size={12} /> : <Play size={12} />}
        </button>

        {/* Speed Selector (inline on wide screens) */}
        <div className="speed-group topbar-wide-only">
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
          <Zap size={12} />
          <span className="hide-xs">Burst</span>
        </button>

        {/* Real SQLite Save Manager */}
        <button
          type="button"
          className="pixel-btn pixel-btn-sm pixel-btn-emerald"
          onClick={onOpenSaveManager}
          title="Open SQLite Save & Share Manager"
        >
          <Save size={12} />
          <span className="hide-sm">Saves ({saveCount})</span>
        </button>

        {/* Secondary Utility Buttons (inline on wide screens >= 1260px) */}
        <div className="topbar-wide-only items-center gap-1.5">
          <button
            type="button"
            className={`pixel-btn pixel-btn-sm ${sfxEnabled ? 'pixel-btn-sky' : ''}`}
            onClick={onToggleSfx}
            title={sfxEnabled ? 'Mute Sound Effects' : 'Enable Sound Effects'}
            aria-label={sfxEnabled ? 'Mute Sound Effects' : 'Enable Sound Effects'}
          >
            {sfxEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
          </button>

          <button
            type="button"
            className={`pixel-btn pixel-btn-sm ${zenMode ? 'pixel-btn-violet' : ''}`}
            onClick={onToggleZen}
            title="Zen Focus Mode"
            aria-label="Toggle Zen Focus Mode"
          >
            {zenMode ? <Minimize size={12} /> : <Maximize size={12} />}
          </button>

          <button
            type="button"
            className="pixel-btn pixel-btn-sm"
            onClick={onOpenShortcuts}
            title="Controls & Shortcuts (?)"
            aria-label="Controls and Keyboard Shortcuts"
          >
            <HelpCircle size={12} />
          </button>

          <button
            type="button"
            className="pixel-btn pixel-btn-sm"
            onClick={onReset}
            title="Reset Simulation"
            aria-label="Reset Simulation"
          >
            <RotateCcw size={12} />
          </button>
        </div>

        {/* Compact Overflow "More" Menu (auto-shown below 1260px so TopBar NEVER clips!) */}
        <div className="relative topbar-compact-only">
          <button
            type="button"
            className={`pixel-btn pixel-btn-sm ${showMoreMenu ? 'pixel-btn-sky' : ''}`}
            onClick={() => {
              setShowCostBreakdown(false);
              setShowMoreMenu((v) => !v);
            }}
            title="More Controls (Speed, Undo, Sound, Reset, Help)"
            aria-label="More Controls"
          >
            <MoreHorizontal size={14} />
          </button>

          {showMoreMenu && (
            <div className="more-popover">
              <div className="flex items-center justify-between mb-2">
                <span className="pixel-heading text-[10px]">MORE CONTROLS</span>
                <span className="cost-meter-pill" style={{ padding: '2px 7px', fontSize: 10 }}>
                  ${snapshot.cloudCost.totalMonthlyUsd.toFixed(2)}/mo
                </span>
              </div>

              {snapshot.mode === 'v1_scenarios' && (
                <div className="mb-2">
                  <div className="text-[10px] font-bold opacity-65 mb-1">LAB DEMO</div>
                  <select
                    value={snapshot.activeScenario}
                    onChange={(e) => {
                      onSelectScenario(e.target.value);
                      setShowMoreMenu(false);
                    }}
                    className="pixel-select w-full"
                    style={{ maxWidth: '100%' }}
                  >
                    {scenarios.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        [{sc.badge}] {sc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="text-[10px] font-bold opacity-65 mb-1">SIMULATION SPEED</div>
              <div className="speed-group w-full mb-2.5" style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)' }}>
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

              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" className="pixel-btn pixel-btn-xs" onClick={onUndo} disabled={!snapshot.canUndo}>
                  <Undo2 size={12} /> Undo
                </button>
                <button type="button" className="pixel-btn pixel-btn-xs" onClick={onRedo} disabled={!snapshot.canRedo}>
                  <Redo2 size={12} /> Redo
                </button>
                <button
                  type="button"
                  className={`pixel-btn pixel-btn-xs ${sfxEnabled ? 'pixel-btn-sky' : ''}`}
                  onClick={onToggleSfx}
                >
                  {sfxEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />} {sfxEnabled ? 'Sound On' : 'Muted'}
                </button>
                <button
                  type="button"
                  className={`pixel-btn pixel-btn-xs ${zenMode ? 'pixel-btn-violet' : ''}`}
                  onClick={() => {
                    onToggleZen();
                    setShowMoreMenu(false);
                  }}
                >
                  {zenMode ? <Minimize size={12} /> : <Maximize size={12} />} {zenMode ? 'Exit Zen' : 'Zen View'}
                </button>
                <button
                  type="button"
                  className="pixel-btn pixel-btn-xs"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onOpenShortcuts();
                  }}
                >
                  <HelpCircle size={12} /> Shortcuts
                </button>
                <button
                  type="button"
                  className="pixel-btn pixel-btn-xs pixel-btn-red"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onReset();
                  }}
                >
                  <RotateCcw size={12} /> Reset
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
