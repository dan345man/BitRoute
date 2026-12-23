import React from 'react';
import type { AppMode } from '../types/simulation';
import type { SaveSlotRow } from '../engine/saveDb';
import { PixelComputerSprite } from '../sprites/pixelSprites';
import { CHALLENGE_LEVELS } from '../data/challenges';
import {
  Play,
  GraduationCap,
  Layers,
  Wrench,
  Trophy,
  Database,
  Star,
  ArrowRight,
  FolderOpen,
  Sparkles,
} from 'lucide-react';

interface LandingHomeProps {
  saveSlots: SaveSlotRow[];
  completedChallenges: Record<string, number>;
  expressOnline: boolean;
  sqliteReady: boolean;
  onStartTutorial: () => void;
  onEnterMode: (mode: AppMode) => void;
  onQuickLoadSave: (slotId: number) => void;
  onOpenSaveManager: () => void;
}

export const LandingHome: React.FC<LandingHomeProps> = ({
  saveSlots,
  completedChallenges,
  expressOnline,
  sqliteReady,
  onStartTutorial,
  onEnterMode,
  onQuickLoadSave,
  onOpenSaveManager,
}) => {
  const totalStars = Object.values(completedChallenges).reduce((sum, s) => sum + s, 0);
  const maxStars = CHALLENGE_LEVELS.length * 3;
  const latestSave = saveSlots[0] ?? null;

  return (
    <div className="home-screen">
      <div className="home-container">
        {/* Top Pill Bar */}
        <div className="home-topbar">
          <div className="brand-badge">
            <Sparkles size={15} />
            <span className="pixel-heading text-xs">LSSLSI v3</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`status-pill ${sqliteReady ? 'pill-ok' : 'pill-warn'}`}>
              <Database size={11} /> {sqliteReady ? 'SQLite WASM Ready' : 'Loading SQLite...'}
            </span>
            <span className={`status-pill ${expressOnline ? 'pill-ok' : 'pill-muted'}`}>
              {expressOnline ? 'Express .sqlite Sync ON' : 'Browser SQLite Local'}
            </span>
            <button type="button" className="pixel-btn pixel-btn-xs" onClick={onOpenSaveManager}>
              <FolderOpen size={12} /> SQL Saves ({saveSlots.length})
            </button>
          </div>
        </div>

        {/* Hero Banner */}
        <section className="home-hero">
          <div className="home-hero-copy">
            <div className="home-eyebrow">INTERACTIVE BACKEND BUILDER &amp; LIVE SQLITE SANDBOX</div>
            <h1 className="pixel-heading home-title">
              BUILD, WIRE &amp; CRASH REAL BACKENDS
            </h1>
            <p className="home-lead">
              No coding required. Drag pixel-art backend computers onto an open field, wire their ports together, watch
              packets flow through real in-browser <b>SQLite WebAssembly</b> databases, and learn why real backend
              architectures work—or melt down.
            </p>

            <div className="home-hero-actions">
              <button type="button" className="pixel-btn pixel-btn-emerald home-cta-primary" onClick={onStartTutorial}>
                <GraduationCap size={17} />
                <span>Play 4-Step Tutorial</span>
                <ArrowRight size={15} />
              </button>

              <button type="button" className="pixel-btn pixel-btn-sky home-cta-secondary" onClick={() => onEnterMode('v2_builder')}>
                <Wrench size={15} />
                <span>Open Blank Builder</span>
              </button>

              {latestSave && (
                <button
                  type="button"
                  className="pixel-btn pixel-btn-amber home-cta-secondary"
                  onClick={() => onQuickLoadSave(latestSave.id)}
                  title={`Load "${latestSave.slotName}" from SQLite game_saves table`}
                >
                  <Play size={14} />
                  <span>Continue: {latestSave.slotName}</span>
                </button>
              )}
            </div>
          </div>

          {/* Animated Pixel Pipeline Showcase */}
          <div className="home-showcase">
            <div className="home-showcase-label">LIVE 4-PART BACKEND PIPELINE</div>
            <div className="home-sprite-row">
              <div className="home-mini-node">
                <PixelComputerSprite kind="client" size={48} />
                <span>CLIENT</span>
              </div>
              <div className="home-wire-arrow">
                <span className="home-pkt-dot pkt-sky">GET</span>
              </div>
              <div className="home-mini-node">
                <PixelComputerSprite kind="gateway" size={48} />
                <span>GATEWAY</span>
              </div>
              <div className="home-wire-arrow">
                <span className="home-pkt-dot pkt-amber">FN</span>
              </div>
              <div className="home-mini-node">
                <PixelComputerSprite kind="serverless" size={48} />
                <span>WORKER</span>
              </div>
              <div className="home-wire-arrow">
                <span className="home-pkt-dot pkt-emerald">SQL</span>
              </div>
              <div className="home-mini-node">
                <PixelComputerSprite kind="sqlite_primary" size={48} />
                <span>SQLITE</span>
              </div>
            </div>
            <div className="home-showcase-foot">
              Real <code>sql.js</code> WASM · True Return Paths · 15 Parts · SQLite Game Saves
            </div>
          </div>
        </section>

        {/* 4 Mode Cards */}
        <section className="home-modes-grid">
          <button type="button" className="home-mode-card card-tutorial" onClick={onStartTutorial}>
            <div className="home-card-icon bg-emerald-600 text-white">
              <GraduationCap size={18} />
            </div>
            <div className="pixel-heading text-xs mb-1">0. SIMPLE TUTORIAL</div>
            <p className="text-[11px] opacity-80 leading-snug mb-2">
              New to backends? Start with just 4 computers and a live auto-checking walkthrough: GET read, POST SQL
              write, inspect tables, and add caching.
            </p>
            <div className="home-card-cta text-emerald-700">
              Start Tutorial <ArrowRight size={12} />
            </div>
          </button>

          <button type="button" className="home-mode-card" onClick={() => onEnterMode('v1_scenarios')}>
            <div className="home-card-icon bg-slate-800 text-white">
              <Layers size={18} />
            </div>
            <div className="pixel-heading text-xs mb-1">1. v1 CLASSIC LAB</div>
            <p className="text-[11px] opacity-80 leading-snug mb-2">
              5 pre-built backend scenarios (Cold Start Storm, SQLite WAL Partition, Rate Limit Shield, Poison Pill DLQ)—all
              fully editable!
            </p>
            <div className="home-card-cta text-sky-600">
              Explore Scenarios <ArrowRight size={12} />
            </div>
          </button>

          <button type="button" className="home-mode-card" onClick={() => onEnterMode('v2_builder')}>
            <div className="home-card-icon bg-sky-700 text-white">
              <Wrench size={18} />
            </div>
            <div className="pixel-heading text-xs mb-1">2. v2 BLANK BUILDER</div>
            <p className="text-[11px] opacity-80 leading-snug mb-2">
              Total freedom on a pannable canvas. Wire any of 15 backend parts together, track your monthly cloud bill,
              and trigger realistic crashes.
            </p>
            <div className="home-card-cta text-sky-600">
              Build Freehand <ArrowRight size={12} />
            </div>
          </button>

          <button type="button" className="home-mode-card" onClick={() => onEnterMode('v3_challenges')}>
            <div className="home-card-icon bg-amber-500 text-slate-950">
              <Trophy size={18} />
            </div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="pixel-heading text-xs">3. v3 CHALLENGES</span>
              <span className="home-star-badge">
                <Star size={10} fill="#ca8a04" color="#ca8a04" /> {totalStars}/{maxStars}
              </span>
            </div>
            <p className="text-[11px] opacity-80 leading-snug mb-2">
              6 escalating backend engineering levels with live SLA goals, timed traffic waves, security attacks, and
              budget star grading.
            </p>
            <div className="home-card-cta text-amber-700">
              Play Missions <ArrowRight size={12} />
            </div>
          </button>
        </section>

        {/* SQLite Save System Footer Banner */}
        <section className="home-save-banner">
          <div className="flex items-center gap-2.5">
            <Database size={18} className="text-sky-600 flex-shrink-0" />
            <div className="text-[11px] leading-snug">
              <b>Powered by Real SQLite Saves:</b> Your custom blueprints &amp; challenge stars are stored inside a real{' '}
              <code>lsslsi-saves.sqlite</code> database using SQL (<code>game_saves</code> &amp;{' '}
              <code>challenge_progress</code> tables). You can inspect the SQL tables or export your <code>.sqlite</code>{' '}
              file anytime!
            </div>
          </div>
          <button type="button" className="pixel-btn pixel-btn-sm pixel-btn-sky flex-shrink-0" onClick={onOpenSaveManager}>
            <FolderOpen size={13} /> Manage SQL Saves ({saveSlots.length})
          </button>
        </section>
      </div>
    </div>
  );
};
