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
            <span className="pixel-heading text-xs">Backend Sim</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`status-pill ${sqliteReady ? 'pill-ok' : 'pill-warn'}`}>
              <Database size={11} /> {sqliteReady ? 'Live Database Ready' : 'Loading Database...'}
            </span>
            <span className={`status-pill ${expressOnline ? 'pill-ok' : 'pill-muted'}`}>
              {expressOnline ? 'Cloud Saves Active' : 'Browser Saves Only'}
            </span>
            <button type="button" className="pixel-btn pixel-btn-xs" onClick={onOpenSaveManager}>
              <FolderOpen size={12} /> Saves ({saveSlots.length})
            </button>
          </div>
        </div>

        {/* Hero Banner */}
        <section className="home-hero">
          <div className="home-hero-copy">
            <div className="home-eyebrow">INTERACTIVE BACKEND SANDBOX &amp; SIMULATOR</div>
            <h1 className="pixel-heading home-title">
              Build, Wire &amp; Test How Apps Work Behind the Scenes
            </h1>
            <p className="home-lead">
              No coding required. Drag backend pieces onto an open canvas, wire them together, watch live{' '}
              <b>Reads</b> and <b>Saves</b> flow into a real database running right in your browser, and see why real
              systems stay fast—or crash.
            </p>

            <div className="home-hero-actions">
              <button type="button" className="pixel-btn pixel-btn-emerald home-cta-primary" onClick={onStartTutorial}>
                <GraduationCap size={17} />
                <span>Start 4-Step Tutorial</span>
                <ArrowRight size={15} />
              </button>

              <button type="button" className="pixel-btn pixel-btn-sky home-cta-secondary" onClick={() => onEnterMode('v2_builder')}>
                <Wrench size={15} />
                <span>Open Builder</span>
              </button>

              {latestSave && (
                <button
                  type="button"
                  className="pixel-btn pixel-btn-amber home-cta-secondary"
                  onClick={() => onQuickLoadSave(latestSave.id)}
                  title={`Load "${latestSave.slotName}"`}
                >
                  <Play size={14} />
                  <span>Continue: {latestSave.slotName}</span>
                </button>
              )}
            </div>
          </div>

          {/* Animated Simple Pipeline Showcase */}
          <div className="home-showcase">
            <div className="home-showcase-label">HOW A SIMPLE BACKEND WORKS</div>
            <div className="home-sprite-row">
              <div className="home-mini-node">
                <PixelComputerSprite kind="client" size={48} />
                <span>USER</span>
              </div>
              <div className="home-wire-arrow">
                <span className="home-pkt-dot pkt-sky">READ</span>
              </div>
              <div className="home-mini-node">
                <PixelComputerSprite kind="gateway" size={48} />
                <span>GATE</span>
              </div>
              <div className="home-wire-arrow">
                <span className="home-pkt-dot pkt-amber">CODE</span>
              </div>
              <div className="home-mini-node">
                <PixelComputerSprite kind="serverless" size={48} />
                <span>WORKER</span>
              </div>
              <div className="home-wire-arrow">
                <span className="home-pkt-dot pkt-emerald">SAVE</span>
              </div>
              <div className="home-mini-node">
                <PixelComputerSprite kind="sqlite_primary" size={48} />
                <span>DATABASE</span>
              </div>
            </div>
            <div className="home-showcase-foot">
              15 Building Blocks · Real In-Browser SQL Database · Instant Crash Explanations
            </div>
          </div>
        </section>

        {/* 4 Clean Mode Cards */}
        <section className="home-modes-grid">
          <button type="button" className="home-mode-card card-tutorial" onClick={onStartTutorial}>
            <div className="home-card-icon bg-emerald-600 text-white">
              <GraduationCap size={18} />
            </div>
            <div className="pixel-heading text-xs mb-1">Tutorial</div>
            <p className="text-[11px] opacity-80 leading-snug mb-2">
              Brand new to backends? Start with 4 simple computers and a quick 4-step checklist to learn reads, saves,
              databases, and fast memory.
            </p>
            <div className="home-card-cta text-emerald-700">
              Start Tutorial <ArrowRight size={12} />
            </div>
          </button>

          <button type="button" className="home-mode-card" onClick={() => onEnterMode('v1_scenarios')}>
            <div className="home-card-icon bg-slate-800 text-white">
              <Layers size={18} />
            </div>
            <div className="pixel-heading text-xs mb-1">Lab</div>
            <p className="text-[11px] opacity-80 leading-snug mb-2">
              Explore ready-made backend demos (traffic spikes, waking workers, database outages, broken jobs)—and edit
              any of them live!
            </p>
            <div className="home-card-cta text-sky-600">
              Open Lab <ArrowRight size={12} />
            </div>
          </button>

          <button type="button" className="home-mode-card" onClick={() => onEnterMode('v2_builder')}>
            <div className="home-card-icon bg-sky-700 text-white">
              <Wrench size={18} />
            </div>
            <div className="pixel-heading text-xs mb-1">Builder</div>
            <p className="text-[11px] opacity-80 leading-snug mb-2">
              Start on an open canvas with total freedom. Wire any of 15 backend parts, track monthly cloud costs, and
              experiment without breaking real servers.
            </p>
            <div className="home-card-cta text-sky-600">
              Open Builder <ArrowRight size={12} />
            </div>
          </button>

          <button type="button" className="home-mode-card" onClick={() => onEnterMode('v3_challenges')}>
            <div className="home-card-icon bg-amber-500 text-slate-950">
              <Trophy size={18} />
            </div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="pixel-heading text-xs">Challenges</span>
              <span className="home-star-badge">
                <Star size={10} fill="#ca8a04" color="#ca8a04" /> {totalStars}/{maxStars}
              </span>
            </div>
            <p className="text-[11px] opacity-80 leading-snug mb-2">
              6 escalating backend missions with real traffic waves, intruder attacks, budget caps, and 1–3 star
              ratings.
            </p>
            <div className="home-card-cta text-amber-700">
              Play Challenges <ArrowRight size={12} />
            </div>
          </button>
        </section>

        {/* Save System Footer Banner */}
        <section className="home-save-banner">
          <div className="flex items-center gap-2.5">
            <Database size={18} className="text-sky-600 flex-shrink-0" />
            <div className="text-[11px] leading-snug">
              <b>Real Database Saves &amp; Shareable Links:</b> Every custom backend you build is saved inside a real
              SQLite file—and you can share any design with a single link!
            </div>
          </div>
          <button type="button" className="pixel-btn pixel-btn-sm pixel-btn-sky flex-shrink-0" onClick={onOpenSaveManager}>
            <FolderOpen size={13} /> Manage Saves ({saveSlots.length})
          </button>
        </section>
      </div>
    </div>
  );
};
