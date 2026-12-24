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

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="brand-badge cursor-pointer" onClick={onGoHome} title="Back to Home">
          <Home size={14} />
          <Cpu size={14} />
          <span className="pixel-heading text-xs">Home</span>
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
          title="Inspect Selected Node"
        >
          <SlidersHorizontal size={12} />
          <span>Inspect</span>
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
            <span>Challenges</span>
          </button>
        </div>

        {snapshot.mode === 'v1_scenarios' && (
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
        )}

        {/* Undo / Redo */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="pixel-btn pixel-btn-xs"
            onClick={onUndo}
            disabled={!snapshot.canUndo}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 size={12} />
          </button>
          <button
            type="button"
            className="pixel-btn pixel-btn-xs"
            onClick={onRedo}
            disabled={!snapshot.canRedo}
            title="Redo (Ctrl+Y)"
          >
            <Redo2 size={12} />
          </button>
        </div>
      </div>

      <div className="topbar-right">
        {/* Live Cloud Cost Meter */}
        <div className="relative">
          <button
            type="button"
            className="cost-meter-pill"
            onClick={() => setShowCostBreakdown((v) => !v)}
            title="Click for itemized monthly cloud bill"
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
                  <div className="text-[11px] opacity-65 italic">No billable services active ($0/mo).</div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Play / Pause & Speed */}
        <button
          type="button"
          className={`pixel-btn pixel-btn-sm ${snapshot.running ? 'pixel-btn-amber' : 'pixel-btn-emerald'}`}
          onClick={onToggleRun}
          title="Play / Pause (Space)"
        >
          {snapshot.running ? <Pause size={12} /> : <Play size={12} />}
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
          <Zap size={12} />
          <span>Burst</span>
        </button>

        {/* Real SQLite Save Manager */}
        <button
          type="button"
          className="pixel-btn pixel-btn-sm pixel-btn-emerald"
          onClick={onOpenSaveManager}
          title="Open SQLite Game Save Manager (game_saves SQL table)"
        >
          <Save size={12} />
          <span>Saves ({saveCount})</span>
        </button>

        {/* SFX Mute & Zen Fullscreen Field */}
        <button
          type="button"
          className={`pixel-btn pixel-btn-sm ${sfxEnabled ? 'pixel-btn-sky' : ''}`}
          onClick={onToggleSfx}
          title={sfxEnabled ? 'Mute Retro SFX' : 'Enable Retro 8-bit SFX'}
        >
          {sfxEnabled ? <Volume2 size={12} /> : <VolumeX size={12} />}
        </button>

        <button
          type="button"
          className={`pixel-btn pixel-btn-sm ${zenMode ? 'pixel-btn-violet' : ''}`}
          onClick={onToggleZen}
          title="Zen Focus Mode (collapse sidebars)"
        >
          {zenMode ? <Minimize size={12} /> : <Maximize size={12} />}
        </button>

        <button type="button" className="pixel-btn pixel-btn-sm" onClick={onOpenShortcuts} title="Controls & Keyboard Shortcuts (?)" aria-label="Controls and Keyboard Shortcuts">
          <HelpCircle size={12} />
        </button>

        <button type="button" className="pixel-btn pixel-btn-sm" onClick={onReset} title="Reset current mode & SQLite DBs" aria-label="Reset Simulation">
          <RotateCcw size={12} />
        </button>
      </div>
    </header>
  );
};
