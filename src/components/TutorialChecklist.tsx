import React from 'react';
import type { SimulationSnapshot } from '../types/simulation';
import { CheckCircle2, Circle, GraduationCap, ArrowRight, Sparkles } from 'lucide-react';

interface TutorialChecklistProps {
  snapshot: SimulationSnapshot;
  selectedNodeId: string | null;
  onJumpToBuilder: () => void;
  onJumpToChallenges: () => void;
  onQuickFire: (type: 'read' | 'write') => void;
}

export const TutorialChecklist: React.FC<TutorialChecklistProps> = ({
  snapshot,
  selectedNodeId,
  onJumpToBuilder,
  onJumpToChallenges,
  onQuickFire,
}) => {
  const step1Done = snapshot.stats.sqlReads >= 1 || snapshot.stats.cacheHits >= 1;
  const step2Done = snapshot.stats.sqlWrites >= 1;
  const step3Done = selectedNodeId === 'sqlite-primary' && step2Done;
  const step4Done = snapshot.nodes.some((n) => n.kind === 'cache');
  const allDone = step1Done && step2Done && step3Done && step4Done;

  const steps = [
    {
      num: 1,
      done: step1Done,
      title: 'Send a GET Read',
      detail: 'Watch it wake FN Worker (Cold Start) → query SQLite → return!',
      action: !step1Done ? () => onQuickFire('read') : undefined,
      actionLabel: 'Fire GET',
    },
    {
      num: 2,
      done: step2Done,
      title: 'Send a POST Write',
      detail: 'Inserts a real row into SQLite Primary & creates a WAL frame.',
      action: step1Done && !step2Done ? () => onQuickFire('write') : undefined,
      actionLabel: 'Fire POST',
    },
    {
      num: 3,
      done: step3Done,
      title: 'Click SQLITE PRIMARY',
      detail: 'Inspect your brand-new row in the live SQLite orders table!',
    },
    {
      num: 4,
      done: step4Done,
      title: 'Add an Edge Cache',
      detail: 'Click "Edge Cache" in the left Toolbox to speed up repeated reads!',
    },
  ];

  return (
    <div className="tutorial-ribbon">
      <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
        <div className="flex items-center gap-2">
          <span className="tutorial-badge">
            <GraduationCap size={12} /> SIMPLE BACKEND TUTORIAL (4 PARTS)
          </span>
          <span className="text-[11px] font-semibold">
            {allDone
              ? 'Awesome! You built & inspected a live backend!'
              : 'Follow these 4 quick steps to understand how a backend works:'}
          </span>
        </div>

        {allDone && (
          <div className="flex items-center gap-1.5">
            <button type="button" className="pixel-btn pixel-btn-xs pixel-btn-sky" onClick={onJumpToBuilder}>
              <Sparkles size={11} /> Try Blank Builder <ArrowRight size={11} />
            </button>
            <button type="button" className="pixel-btn pixel-btn-xs pixel-btn-amber" onClick={onJumpToChallenges}>
              Try Challenges <ArrowRight size={11} />
            </button>
          </div>
        )}
      </div>

      <div className="tutorial-steps-grid">
        {steps.map((st) => (
          <div key={st.num} className={`tutorial-step-chip ${st.done ? 'tut-done' : ''}`}>
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1 font-bold text-[10.5px]">
                {st.done ? <CheckCircle2 size={12} className="text-emerald-600" /> : <Circle size={12} className="opacity-50" />}
                <span>
                  {st.num}. {st.title}
                </span>
              </div>
              {st.action && (
                <button type="button" className="pixel-btn pixel-btn-xs pixel-btn-emerald" onClick={st.action}>
                  {st.actionLabel}
                </button>
              )}
            </div>
            <div className="text-[9.5px] opacity-80 mt-0.5 leading-snug">{st.detail}</div>
          </div>
        ))}
      </div>
    </div>
  );
};
