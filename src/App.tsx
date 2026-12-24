import React, { useEffect, useState } from 'react';
import { sqliteEngine } from './engine/sqliteEngine';
import { saveDb, type SaveSlotRow } from './engine/saveDb';
import { soundEngine } from './engine/soundEngine';
import { DEFAULT_SCENARIOS, simulationEngine } from './engine/simulationEngine';
import { SCENARIO_GUIDES, SPRITE_GUIDES } from './data/explanations';
import { decodeBlueprintFromHash } from './utils/blueprintShare';
import type { AppMode, BlueprintData, NodeKind, PortName, ScenarioPreset, SimulationSnapshot } from './types/simulation';
import { LandingHome } from './components/LandingHome';
import { SaveManagerModal } from './components/SaveManagerModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { TopBar } from './components/TopBar';
import { PartsToolbox } from './components/PartsToolbox';
import { FieldCanvas } from './components/FieldCanvas';
import { SpriteInspector } from './components/SpriteInspector';
import { EventTicker } from './components/EventTicker';

export const App: React.FC = () => {
  const [showHome, setShowHome] = useState<boolean>(true);
  const [showSaveModal, setShowSaveModal] = useState<boolean>(false);
  const [showShortcuts, setShowShortcuts] = useState<boolean>(false);
  const [saveSlots, setSaveSlots] = useState<SaveSlotRow[]>([]);
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(() => simulationEngine.getSnapshot());
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('sqlite-primary');
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioPreset[]>(DEFAULT_SCENARIOS);
  const [lastChangeNote, setLastChangeNote] = useState<string | null>(null);
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(true);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [isCompact, setIsCompact] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 1080 : false
  );
  const [mobilePartsOpen, setMobilePartsOpen] = useState<boolean>(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState<boolean>(false);

  useEffect(() => {
    const onResize = () => setIsCompact(window.innerWidth <= 1080);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const reportChange = (msg: string) => setLastChangeNote(msg);

  const refreshSaveSlots = () => {
    setSaveSlots(saveDb.listSlots());
  };

  useEffect(() => {
    const unsub = simulationEngine.subscribe(setSnapshot);

    sqliteEngine
      .init()
      .then(() => {
        // Support opening shared `#bp=...` architecture links directly!
        if (window.location.hash && window.location.hash.includes('bp=')) {
          const shared = decodeBlueprintFromHash(window.location.hash);
          if (shared && shared.nodes.length > 0) {
            simulationEngine.importBlueprint(shared);
            setSelectedNodeId(shared.nodes[0]?.id ?? null);
            setShowHome(false);
            reportChange(`Loaded shared backend blueprint (${shared.nodes.length} parts, ${shared.links.length} wires)!`);
          }
        }
        setSnapshot(simulationEngine.getSnapshot());
      })
      .catch((err) => console.error('SQLite WASM init failed:', err));

    saveDb
      .init()
      .then(() => {
        refreshSaveSlots();
        const stars = saveDb.getChallengeStars();
        if (Object.keys(stars).length > 0) {
          simulationEngine.hydrateChallengeStars(stars);
        }
      })
      .catch((err) => console.error('SQLite Save DB init failed:', err));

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

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showShortcuts) {
          setShowShortcuts(false);
          return;
        }
        if (showSaveModal) {
          setShowSaveModal(false);
          return;
        }
        setMobilePartsOpen(false);
        setMobileInspectorOpen(false);
        return;
      }

      if (showHome || showSaveModal || showShortcuts) return;

      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (simulationEngine.redo()) reportChange('Redid last canvas change.');
        } else {
          if (simulationEngine.undo()) reportChange('Undid last canvas change.');
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (simulationEngine.redo()) reportChange('Redid last canvas change.');
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedLinkId) {
          e.preventDefault();
          simulationEngine.removeLink(selectedLinkId);
          setSelectedLinkId(null);
          reportChange('Cut selected wire (Delete key).');
        } else if (selectedNodeId) {
          e.preventDefault();
          simulationEngine.removeNode(selectedNodeId);
          setSelectedNodeId(null);
          reportChange('Deleted selected computer sprite (Ctrl+Z to undo).');
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        const next = !simulationEngine.getSnapshot().running;
        simulationEngine.setRunning(next);
        reportChange(next ? 'Resumed simulation (Space).' : 'Paused simulation (Space).');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showHome, showSaveModal, showShortcuts, selectedNodeId, selectedLinkId]);

  const selectedNode = snapshot.nodes.find((n) => n.id === selectedNodeId) ?? null;

  const handleSaveSlot = async (slotName: string) => {
    const bp = simulationEngine.exportBlueprint();
    await saveDb.saveSlot(slotName, bp, snapshot.cloudCost.totalMonthlyUsd);
    refreshSaveSlots();
    reportChange(`Saved "${slotName}" into real SQLite game_saves table!`);
  };

  const handleLoadSlot = (slotId: number) => {
    const bp = saveDb.loadSlotBlueprint(slotId);
    if (bp) {
      simulationEngine.importBlueprint(bp);
      setSelectedNodeId(bp.nodes[0]?.id ?? null);
      setShowHome(false);
      reportChange(`Loaded save slot #${slotId} from SQLite (${bp.nodes.length} parts, ${bp.links.length} wires)!`);
    }
  };

  const handleDeleteSlot = async (slotId: number) => {
    await saveDb.deleteSlot(slotId);
    refreshSaveSlots();
    reportChange(`Deleted save slot #${slotId} via SQL DELETE.`);
  };

  const handleStartTutorial = () => {
    simulationEngine.loadTutorialScenario();
    setSelectedNodeId('client-1');
    setSelectedLinkId(null);
    setShowHome(false);
    reportChange('Welcome to the 4-part Simple Backend Tutorial! Follow Steps 1–4 at the top of the field.');
  };

  const handleSetMode = (mode: AppMode) => {
    simulationEngine.setMode(mode);
    setSelectedLinkId(null);
    setSelectedNodeId(mode === 'v1_scenarios' ? 'sqlite-primary' : 'client-1');
    setShowHome(false);
    reportChange(
      mode === 'v3_challenges'
        ? 'Entered Challenges! Build a backend that hits every goal, then press Start Wave!'
        : mode === 'v2_builder'
        ? 'Switched to Builder! Drag parts from the left toolbox, wire ports freely, and test crashes!'
        : 'Switched to Lab! Explore ready-made demos or edit them live.'
    );
  };

  const handleAddNode = (kind: NodeKind, x?: number, y?: number) => {
    const added = simulationEngine.addNode(kind, x, y);
    setSelectedNodeId(added.id);
    const guide = SPRITE_GUIDES[kind];
    reportChange(`Added ${added.label} (${guide.baseCostNote}). Wire its ports to connect!`);
  };

  return (
    <>
      {showHome ? (
        <LandingHome
          saveSlots={saveSlots}
          completedChallenges={snapshot.completedChallenges}
          expressOnline={snapshot.expressOnline}
          sqliteReady={snapshot.sqliteReady}
          onStartTutorial={handleStartTutorial}
          onEnterMode={handleSetMode}
          onQuickLoadSave={handleLoadSlot}
          onOpenSaveManager={() => setShowSaveModal(true)}
        />
      ) : (
        <div className="app-shell">
          <TopBar
            snapshot={snapshot}
            scenarios={scenarios}
            saveCount={saveSlots.length}
            sfxEnabled={sfxEnabled}
            zenMode={zenMode}
            onGoHome={() => {
              setMobilePartsOpen(false);
              setMobileInspectorOpen(false);
              setShowHome(true);
            }}
            onToggleMobileParts={() => {
              setMobileInspectorOpen(false);
              setMobilePartsOpen((v) => !v);
            }}
            onToggleMobileInspector={() => {
              setMobilePartsOpen(false);
              setMobileInspectorOpen((v) => !v);
            }}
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
              if (id === 'tutorial_simple') setSelectedNodeId('client-1');
              const sc = SCENARIO_GUIDES[id];
              if (sc) reportChange(`Loaded "${sc.title}": ${sc.whatChangesAutomatically}`);
            }}
            onBurst={() => {
              simulationEngine.sendBurst(8, 'mixed');
              reportChange('Fired 8x Mixed Burst through your wired backend!');
            }}
            onReset={() => {
              simulationEngine.resetSimulation();
              reportChange('Reset current mode, incidents, latency percentiles, and isolated WASM SQLite DBs.');
            }}
            onOpenSaveManager={() => setShowSaveModal(true)}
            onUndo={() => {
              if (simulationEngine.undo()) reportChange('Undid last canvas edit (Ctrl+Z).');
            }}
            onRedo={() => {
              if (simulationEngine.redo()) reportChange('Redid last canvas edit (Ctrl+Y).');
            }}
            onToggleSfx={() => {
              const next = !sfxEnabled;
              setSfxEnabled(next);
              soundEngine.setEnabled(next);
              reportChange(next ? 'Retro 8-bit SFX enabled.' : 'Retro SFX muted.');
            }}
            onToggleZen={() => setZenMode((z) => !z)}
            onOpenShortcuts={() => setShowShortcuts(true)}
          />

          <main className="workspace-main">
            {isCompact && (mobilePartsOpen || mobileInspectorOpen) && (
              <div
                className="mobile-drawer-backdrop"
                onClick={() => {
                  setMobilePartsOpen(false);
                  setMobileInspectorOpen(false);
                }}
              />
            )}

            {!zenMode && (
              <PartsToolbox
                onAddNode={(kind) => handleAddNode(kind)}
                defaultOpen={true}
                isCompact={isCompact}
                mobileOpen={mobilePartsOpen}
                onCloseMobile={() => setMobilePartsOpen(false)}
              />
            )}

            <div className="field-wrapper">
              <FieldCanvas
                snapshot={snapshot}
                mode={snapshot.mode}
                nodes={snapshot.nodes}
                links={snapshot.links}
                packets={snapshot.packets}
                popups={snapshot.popups}
                incidents={snapshot.incidents}
                challengeState={snapshot.challengeState}
                completedChallenges={snapshot.completedChallenges}
                selectedNodeId={selectedNodeId}
                selectedLinkId={selectedLinkId}
                activeScenario={snapshot.activeScenario}
                onSelectNode={(id) => setSelectedNodeId(id)}
                onSelectLink={(id) => setSelectedLinkId(id)}
                onMoveNode={(id, x, y, snap) => simulationEngine.moveNode(id, x, y, snap)}
                onNodeMoveStart={() => simulationEngine.pushHistory()}
                onDropNewNode={(kind, x, y) => handleAddNode(kind, x, y)}
                onRemoveNode={(id) => {
                  simulationEngine.removeNode(id);
                  if (selectedNodeId === id) setSelectedNodeId(null);
                }}
                onAddLink={(fromId, toId, fromPort: PortName) => {
                  const res = simulationEngine.addLink(fromId, toId, fromPort);
                  if (res.ok) {
                    const f = snapshot.nodes.find((n) => n.id === fromId)?.label ?? fromId;
                    const t = snapshot.nodes.find((n) => n.id === toId)?.label ?? toId;
                    reportChange(`Wired ${f} [${fromPort.toUpperCase()}] → ${t}!`);
                  } else if (res.reason) {
                    reportChange(res.reason);
                  }
                }}
                onRemoveLink={(linkId) => {
                  simulationEngine.removeLink(linkId);
                  if (selectedLinkId === linkId) setSelectedLinkId(null);
                  reportChange('Cut wire.');
                }}
                onClearCanvas={() => {
                  simulationEngine.clearCanvas();
                  setSelectedNodeId(null);
                  setSelectedLinkId(null);
                  reportChange('Cleared canvas (Ctrl+Z to undo).');
                }}
                onClearIncidents={() => simulationEngine.clearIncidents()}
                onQuickFire={(type) => {
                  simulationEngine.sendRequest({ type });
                  reportChange(`Fired ${type.toUpperCase()} request along your wired pipeline.`);
                }}
                onSelectChallenge={(id) => {
                  simulationEngine.selectChallenge(id);
                  setSelectedNodeId('client-1');
                }}
                onStartChallengeWave={() => simulationEngine.startChallengeWave()}
                onStopChallengeWave={() => simulationEngine.stopChallengeWave()}
                onJumpToMode={handleSetMode}
              />
            </div>

            {!zenMode && (!isCompact || mobileInspectorOpen) && (
              <SpriteInspector
                node={selectedNode}
                snapshot={snapshot}
                lastChangeNote={lastChangeNote}
                onReportChange={reportChange}
                onSelectNode={(id) => setSelectedNodeId(id)}
                onClose={() => {
                  if (isCompact) setMobileInspectorOpen(false);
                  else setSelectedNodeId(null);
                }}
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
                onRunSql={(nodeId, sql) => simulationEngine.runDirectSql(nodeId, sql)}
              />
            )}
          </main>

          {!zenMode && <EventTicker snapshot={snapshot} onSelectNode={(id) => setSelectedNodeId(id)} />}
        </div>
      )}

      {showSaveModal && (
        <SaveManagerModal
          slots={saveSlots}
          currentBlueprint={simulationEngine.exportBlueprint()}
          currentNodeCount={snapshot.nodes.length}
          currentLinkCount={snapshot.links.length}
          currentCost={snapshot.cloudCost.totalMonthlyUsd}
          onClose={() => setShowSaveModal(false)}
          onSaveSlot={handleSaveSlot}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onImportBlueprintJson={(bp: BlueprintData) => {
            simulationEngine.importBlueprint(bp);
            setSelectedNodeId(bp.nodes[0]?.id ?? null);
            setShowHome(false);
            reportChange(`Imported JSON blueprint (${bp.nodes.length} parts, ${bp.links.length} wires)!`);
          }}
          onReloadFromSqliteFile={() => {
            refreshSaveSlots();
            const stars = saveDb.getChallengeStars();
            if (Object.keys(stars).length > 0) simulationEngine.hydrateChallengeStars(stars);
          }}
        />
      )}

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}
    </>
  );
};

export default App;
