import React, { useEffect, useState } from 'react';
import { sqliteEngine } from './engine/sqliteEngine';
import { DEFAULT_SCENARIOS, simulationEngine } from './engine/simulationEngine';
import { SCENARIO_GUIDES, SPRITE_GUIDES } from './data/explanations';
import type { AppMode, NodeKind, ScenarioPreset, SimulationSnapshot } from './types/simulation';
import { TopBar } from './components/TopBar';
import { PartsToolbox } from './components/PartsToolbox';
import { FieldCanvas } from './components/FieldCanvas';
import { SpriteInspector } from './components/SpriteInspector';
import { EventTicker } from './components/EventTicker';

export const App: React.FC = () => {
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(() => simulationEngine.getSnapshot());
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('sqlite-primary');
  const [scenarios, setScenarios] = useState<ScenarioPreset[]>(DEFAULT_SCENARIOS);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [lastChangeNote, setLastChangeNote] = useState<string | null>(null);

  const reportChange = (msg: string) => setLastChangeNote(msg);

  useEffect(() => {
    const unsub = simulationEngine.subscribe(setSnapshot);

    sqliteEngine
      .init()
      .then(() => setSnapshot(simulationEngine.getSnapshot()))
      .catch((err) => console.error('SQLite WASM init failed:', err));

    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(() => {
        simulationEngine.setExpressOnline(true);
        return fetch('/api/scenarios').then((r) => (r.ok ? r.json() : null));
      })
      .then((scData) => {
        if (scData?.scenarios?.length) setScenarios(scData.scenarios);
      })
      .catch(() => simulationEngine.setExpressOnline(false));

    let rafId = 0;
    let lastTime = performance.now();
    const loop = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;
      simulationEngine.tick(dt);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      unsub();
    };
  }, []);

  const selectedNode = snapshot.nodes.find((n) => n.id === selectedNodeId) ?? null;

  const handleSaveLayout = async () => {
    const positions: Record<string, { x: number; y: number }> = {};
    for (const n of snapshot.nodes) positions[n.id] = { x: n.x, y: n.y };
    try {
      const res = await fetch('/api/layouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ positions, stats: snapshot.stats }),
      });
      setSaveNotice(res.ok ? 'Saved!' : 'Local!');
    } catch {
      localStorage.setItem('lsslsi_layout', JSON.stringify(positions));
      setSaveNotice('Local!');
    }
    window.setTimeout(() => setSaveNotice(null), 1800);
  };

  const handleSetMode = (mode: AppMode) => {
    simulationEngine.setMode(mode);
    setSelectedNodeId(mode === 'v2_builder' ? 'client-1' : 'sqlite-primary');
    reportChange(
      mode === 'v2_builder'
        ? 'Switched to v2 Blank Builder! Drag parts from the left Toolbox and wire OUT → IN dots freely.'
        : 'Switched to v1 Classic Scenarios (still editable — add parts or cut/add wires anytime!).'
    );
  };

  const handleAddNode = (kind: NodeKind, x?: number, y?: number) => {
    const added = simulationEngine.addNode(kind, x, y);
    setSelectedNodeId(added.id);
    const guide = SPRITE_GUIDES[kind];
    reportChange(`Added ${added.label} (${guide.baseCostNote}). Click its green OUT dot or wire another node into its blue IN dot!`);
  };

  return (
    <div className="app-shell">
      <TopBar
        snapshot={snapshot}
        scenarios={scenarios}
        saveNotice={saveNotice}
        onSetMode={handleSetMode}
        onToggleRun={() => {
          const next = !snapshot.running;
          simulationEngine.setRunning(next);
          reportChange(next ? 'Resumed simulation clock.' : 'Paused simulation clock.');
        }}
        onSetSpeed={(sp) => {
          simulationEngine.setSpeed(sp);
          reportChange(`Simulation speed set to ${sp}x.`);
        }}
        onSelectScenario={(id) => {
          simulationEngine.loadScenario(id);
          const sc = SCENARIO_GUIDES[id];
          if (sc) reportChange(`Loaded "${sc.title}": ${sc.whatChangesAutomatically}`);
        }}
        onBurst={() => {
          simulationEngine.sendBurst(8, 'mixed');
          reportChange('Fired 8x Mixed Burst through your wired backend pipeline.');
        }}
        onReset={() => {
          simulationEngine.resetSimulation();
          reportChange('Reset field, incidents, counters, and both real WASM SQLite databases.');
        }}
        onSaveLayout={handleSaveLayout}
      />

      <main className="workspace-main">
        <PartsToolbox onAddNode={(kind) => handleAddNode(kind)} defaultOpen={true} />

        <div className="field-wrapper">
          <FieldCanvas
            mode={snapshot.mode}
            nodes={snapshot.nodes}
            links={snapshot.links}
            packets={snapshot.packets}
            incidents={snapshot.incidents}
            selectedNodeId={selectedNodeId}
            activeScenario={snapshot.activeScenario}
            simTimeMs={snapshot.simTimeMs}
            onSelectNode={(id) => setSelectedNodeId(id)}
            onMoveNode={(id, x, y) => simulationEngine.moveNode(id, x, y)}
            onDropNewNode={(kind, x, y) => handleAddNode(kind, x, y)}
            onRemoveNode={(id) => {
              simulationEngine.removeNode(id);
              if (selectedNodeId === id) setSelectedNodeId(null);
            }}
            onAddLink={(fromId, toId) => {
              const res = simulationEngine.addLink(fromId, toId);
              if (res.ok) {
                const f = snapshot.nodes.find((n) => n.id === fromId)?.label ?? fromId;
                const t = snapshot.nodes.find((n) => n.id === toId)?.label ?? toId;
                reportChange(`Wired ${f} → ${t}! Fire traffic to test how packets flow (or crash!) across this connection.`);
              } else if (res.reason) {
                reportChange(res.reason);
              }
            }}
            onRemoveLink={(linkId) => {
              simulationEngine.removeLink(linkId);
              reportChange('Cut wire — traffic will no longer flow along that connection.');
            }}
            onClearCanvas={() => {
              simulationEngine.clearCanvas();
              setSelectedNodeId(null);
              reportChange('Cleared the entire canvas! Drag parts from the left Toolbox to build from scratch.');
            }}
            onClearIncidents={() => simulationEngine.clearIncidents()}
            onQuickFire={(type) => {
              simulationEngine.sendRequest({ type });
              reportChange(`Fired ${type.toUpperCase()} request from Client along your wired pipeline.`);
            }}
          />
        </div>

        <SpriteInspector
          node={selectedNode}
          snapshot={snapshot}
          lastChangeNote={lastChangeNote}
          onReportChange={reportChange}
          onSelectNode={(id) => setSelectedNodeId(id)}
          onClose={() => setSelectedNodeId(null)}
          onToggleEnabled={(id) => simulationEngine.toggleNodeEnabled(id)}
          onRemoveNode={(id) => {
            simulationEngine.removeNode(id);
            if (selectedNodeId === id) setSelectedNodeId(null);
          }}
          onRemoveLink={(id) => simulationEngine.removeLink(id)}
          onUpdateNode={(id, fn) => simulationEngine.updateNodeConfig(id, fn)}
          onSendRequest={(opts) => simulationEngine.sendRequest(opts)}
          onSendBurst={(cnt, mode) => simulationEngine.sendBurst(cnt, mode)}
          onSetAutoRps={(rps) => simulationEngine.setAutoTrafficRps(rps)}
          onSetReadRatio={(r) => simulationEngine.setReadWriteRatio(r)}
          onSetExpressBridge={(use) => simulationEngine.setUseExpressBridge(use)}
          onFlushCache={(id) => simulationEngine.flushCache(id)}
          onForceServerlessState={(id, st) => simulationEngine.forceServerlessState(id, st)}
          onAddServerless={() => {
            const added = simulationEngine.addServerlessWorker();
            setSelectedNodeId(added.id);
          }}
          onReplayDlq={(id) => simulationEngine.replayDlq(id)}
          onTriggerCheckpoint={(id) => simulationEngine.triggerWalCheckpoint(id)}
          onTogglePartition={(id) => simulationEngine.toggleReplicaPartition(id)}
          onTriggerCron={(id) => simulationEngine.triggerCronNow(id)}
          onRunSql={(target, sql) => simulationEngine.runDirectSql(target, sql)}
        />
      </main>

      <EventTicker snapshot={snapshot} onSelectNode={(id) => setSelectedNodeId(id)} />
    </div>
  );
};

export default App;
