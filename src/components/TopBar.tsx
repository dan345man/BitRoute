import React from 'react';
import type { ScenarioPreset, SimulationSnapshot } from '../types/simulation';
import { Play, Pause, RotateCcw, Zap, Save, Cpu, Database, Server } from 'lucide-react';

interface TopBarProps {
  snapshot: SimulationSnapshot;
  scenarios: ScenarioPreset[];
  saveNotice: string | null;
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
  onToggleRun,
  onSetSpeed,
  onSelectScenario,
  onBurst,
  onReset,
  onSaveLayout,
}) => {
  const currentScenario = scenarios.find((s) => s.id === snapshot.activeScenario) ?? scenarios[0];

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand-badge">
          <Cpu size={16} />
          <div>
            <div className="pixel-heading text-xs leading-none">LSSLSI</div>
            <div className="text-[10px] opacity-75 leading-tight">Serverless SQLite Sim</div>
          </div>
        </div>

        {/* Scenario Switcher */}
        <div className="scenario-picker">
          <label htmlFor="scenario-select" className="text-[10px] font-bold opacity-70 uppercase">
            Scenario:
          </label>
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

        {currentScenario && (
          <div className="scenario-hint hidden xl:block" title={currentScenario.description}>
            {currentScenario.stepsHint}
          </div>
        )}
      </div>

      <div className="topbar-right">
        {/* Status Pills */}
        <div className="hidden lg:flex items-center gap-1.5 mr-1">
          <span className={`status-pill ${snapshot.sqliteReady ? 'pill-ok' : 'pill-warn'}`}>
            <Database size={11} /> {snapshot.sqliteReady ? 'SQLite WASM' : 'Loading DB'}
          </span>
          <span className={`status-pill ${snapshot.expressOnline ? 'pill-ok' : 'pill-muted'}`}>
            <Server size={11} /> {snapshot.expressOnline ? 'Express :3001' : 'Browser Only'}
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
          title="Save field layout to Express backend"
        >
          <Save size={13} />
          <span>{saveNotice ?? 'Save'}</span>
        </button>

        <button type="button" className="pixel-btn pixel-btn-sm" onClick={onReset} title="Reset simulation & SQLite DBs">
          <RotateCcw size={13} />
        </button>
      </div>
    </header>
  );
};
