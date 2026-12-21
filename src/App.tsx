import React, { useEffect, useState } from 'react';
import { sqliteEngine } from './engine/sqliteEngine';
import { DEFAULT_SCENARIOS, simulationEngine } from './engine/simulationEngine';
import { SCENARIO_GUIDES } from './data/explanations';
import type { ScenarioPreset, SimulationSnapshot } from './types/simulation';
import { TopBar } from './components/TopBar';
import { FieldCanvas } from './components/FieldCanvas';
import { SpriteInspector } from './components/SpriteInspector';
import { EventTicker } from './components/EventTicker';

export const App: React.FC = () => {
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(() => simulationEngine.getSnapshot());
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('sqlite-primary');
  const [scenarios, setScenarios] = useState<ScenarioPreset[]>(DEFAULT_SCENARIOS);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [lastChangeNote, setLastChangeNote] = useState<string | null>(null);

  const reportChange = (msg: string) => {
    setLastChangeNote(msg);
  };

  // Initialize real in-browser SQLite WASM + subscribe to simulation state
  useEffect(() => {
    const unsub = simulationEngine.subscribe(setSnapshot);

    sqliteEngine
      .init()
      .then(() => {
        setSnapshot(simulationEngine.getSnapshot());
      })
      .catch((err) => {
        console.error('SQLite WASM failed to initialize:', err);
      });

    // Probe Express.js backend (:3001 via Vite proxy /api)
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(() => {
        simulationEngine.setExpressOnline(true);
        return Promise.all([
          fetch('/api/scenarios').then((r) => (r.ok ? r.json() : null)),
          fetch('/api/layouts').then((r) => (r.ok ? r.json() : null)),
        ]);
      })
      .then(([scData, layoutData]) => {
        if (scData?.scenarios?.length) {
          setScenarios(scData.scenarios);
        }
        if (layoutData?.positions && Object.keys(layoutData.positions).length > 0) {
          simulationEngine.applyNodePositions(layoutData.positions);
        }
      })
      .catch(() => {
        simulationEngine.setExpressOnline(false);
      });

    // Real-time simulation animation loop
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
    for (const n of snapshot.nodes) {
      positions[n.id] = { x: n.x, y: n.y };
    }
    try {
      const res = await fetch('/api/layouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ positions, stats: snapshot.stats }),
      });
      if (res.ok) {
        setSaveNotice('Saved!');
      } else {
        localStorage.setItem('lsslsi_layout', JSON.stringify(positions));
        setSaveNotice('Local!');
      }
    } catch {
      localStorage.setItem('lsslsi_layout', JSON.stringify(positions));
      setSaveNotice('Local!');
    }
    window.setTimeout(() => setSaveNotice(null), 1800);
  };

  return (
    <div className="app-shell">
      <TopBar
        snapshot={snapshot}
        scenarios={scenarios}
        saveNotice={saveNotice}
        onToggleRun={() => {
          const next = !snapshot.running;
          simulationEngine.setRunning(next);
          reportChange(
            next
              ? 'Resumed simulation clock: packets, TTL timers, token refills, and worker lifecycles are running.'
              : 'Paused simulation clock: all packets and timers are frozen so you can inspect state step-by-step.'
          );
        }}
        onSetSpeed={(sp) => {
          simulationEngine.setSpeed(sp);
          reportChange(
            `Simulation speed set to ${sp}x — slows down or speeds up packet flight, cold-start boots, TTL countdowns, and WAL syncs.`
          );
        }}
        onSelectScenario={(id) => {
          simulationEngine.loadScenario(id);
          const sc = SCENARIO_GUIDES[id];
          if (sc) {
            reportChange(`Loaded "${sc.title}": ${sc.whatChangesAutomatically}`);
          }
        }}
        onBurst={() => {
          simulationEngine.sendBurst(8, 'mixed');
          reportChange(
            'Fired 8x Mixed Burst: sends reads, writes, and async jobs rapidly to test rate limiting, caching, cold starts, and WAL sync.'
          );
        }}
        onReset={() => {
          simulationEngine.resetSimulation();
          reportChange('Reset all sprites, counters, queues, cache entries, and both real SQLite WASM databases back to fresh seed data.');
        }}
        onSaveLayout={handleSaveLayout}
      />

      <main className="workspace-main">
        <div className="field-wrapper">
          <FieldCanvas
            nodes={snapshot.nodes}
            links={snapshot.links}
            packets={snapshot.packets}
            selectedNodeId={selectedNodeId}
            activeScenario={snapshot.activeScenario}
            simTimeMs={snapshot.simTimeMs}
            onSelectNode={(id) => setSelectedNodeId(id)}
            onMoveNode={(id, x, y) => simulationEngine.moveNode(id, x, y)}
            onAddServerless={() => {
              const added = simulationEngine.addServerlessWorker();
              if (added) {
                setSelectedNodeId(added.id);
                reportChange(`Added ${added.label}: horizontal scale-out gives Load Balancer another serverless container to share traffic.`);
              }
            }}
            onQuickFire={(type) => {
              simulationEngine.sendRequest({ type });
              if (type === 'read') {
                reportChange('Fired GET Read: checks Edge Cache first (fast ~6ms hit); on miss, runs Serverless → SQLite Edge Replica.');
              } else if (type === 'write') {
                reportChange('Fired POST Write: inserts a real row in SQLite Primary, invalidates Edge Cache, and streams a WAL frame to Replica.');
              } else {
                reportChange('Fired Async Job: replies 202 immediately from Async Queue and flushes the SQLite insert in the background.');
              }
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
          onUpdateNode={(id, fn) => simulationEngine.updateNodeConfig(id, fn)}
          onSendRequest={(opts) => simulationEngine.sendRequest(opts)}
          onSendBurst={(cnt, mode) => simulationEngine.sendBurst(cnt, mode)}
          onSetAutoRps={(rps) => simulationEngine.setAutoTrafficRps(rps)}
          onSetReadRatio={(r) => simulationEngine.setReadWriteRatio(r)}
          onSetExpressBridge={(use) => simulationEngine.setUseExpressBridge(use)}
          onFlushCache={() => simulationEngine.flushCache()}
          onForceServerlessState={(id, st) => simulationEngine.forceServerlessState(id, st)}
          onAddServerless={() => {
            const added = simulationEngine.addServerlessWorker();
            if (added) setSelectedNodeId(added.id);
          }}
          onRemoveServerless={(id) => {
            simulationEngine.removeServerlessWorker(id);
            if (selectedNodeId === id) setSelectedNodeId('lb-1');
          }}
          onReplayDlq={() => simulationEngine.replayDlq()}
          onTriggerCheckpoint={() => simulationEngine.triggerWalCheckpoint()}
          onTogglePartition={() => simulationEngine.toggleReplicaPartition()}
          onRunSql={(target, sql) => simulationEngine.runDirectSql(target, sql)}
        />
      </main>

      <EventTicker snapshot={snapshot} onSelectNode={(id) => setSelectedNodeId(id)} />
    </div>
  );
};

export default App;
