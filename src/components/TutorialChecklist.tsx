import React, { useEffect, useState } from 'react';
import type { SimulationSnapshot } from '../types/simulation';
import { CheckCircle2, Circle, GraduationCap, ArrowRight, Sparkles, ChevronDown, ChevronUp } from 'lucide-react';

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
  const [expanded, setExpanded] = useState(true);
  const [inspectedDbOnce, setInspectedDbOnce] = useState(false);
  const step1Done = snapshot.stats.sqlReads >= 1 || snapshot.stats.cacheHits >= 1;
  const step2Done = snapshot.stats.sqlWrites >= 1;

  // Latch Step 3 once the player inspects any Main Database after Step 2 so Step 4 doesn't uncheck Step 3!
  useEffect(() => {
    if (!step2Done) {
      setInspectedDbOnce(false);
      return;
    }
    const selectedNode = snapshot.nodes.find((n) => n.id === selectedNodeId);
    if (selectedNode?.kind === 'sqlite_primary') {
      setInspectedDbOnce(true);
    }
  }, [selectedNodeId, step2Done, snapshot.nodes]);

  const step3Done = inspectedDbOnce && step2Done;
  const step4Done = snapshot.nodes.some((n) => n.kind === 'cache');
  const doneCount = [step1Done, step2Done, step3Done, step4Done].filter(Boolean).length;
  const allDone = doneCount === 4;

  const steps = [
    {
      num: 1,
      done: step1Done,
      title: 'Send a Read (GET)',
      detail: 'Watch it wake Cloud Worker → ask Main Database → return!',
      action: !step1Done ? () => onQuickFire('read') : undefined,
      actionLabel: 'Send Read',
    },
    {
      num: 2,
      done: step2Done,
      title: 'Send a Save (POST)',
      detail: 'Saves a real order row into your live Main Database.',
      action: step1Done && !step2Done ? () => onQuickFire('write') : undefined,
      actionLabel: 'Send Save',
    },
    {
      num: 3,
      done: step3Done,
      title: 'Click Main Database',
      detail: 'View your brand-new saved row in the live orders table!',
    },
    {
      num: 4,
      done: step4Done,
      title: 'Add Fast Memory',
      detail: 'Click "Fast Memory" in the left Toolbox to speed up repeat reads!',
    },
  ];

  const nextStep = steps.find((s) => !s.done) ?? steps[steps.length - 1];

  return (
    <div className="tutorial-ribbon">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="tutorial-badge flex-shrink-0">
            <GraduationCap size={12} /> TUTORIAL ({doneCount}/4)
          </span>
          <span className="text-[11px] font-semibold truncate desktop-only-inline">
            {allDone
              ? 'Awesome! You built & inspected a live backend!'
              : 'Follow these 4 quick steps to learn how a backend works:'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0">
          {allDone && (
            <>
              <button type="button" className="pixel-btn pixel-btn-xs pixel-btn-sky" onClick={onJumpToBuilder}>
                <Sparkles size={11} /> Builder <ArrowRight size={11} />
              </button>
              <button type="button" className="pixel-btn pixel-btn-xs pixel-btn-amber" onClick={onJumpToChallenges}>
                Challenges <ArrowRight size={11} />
              </button>
            </>
          )}
          <button
            type="button"
            className="guide-close-btn"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Collapse tutorial steps' : 'Expand tutorial steps'}
            aria-label={expanded ? 'Collapse tutorial steps' : 'Expand tutorial steps'}
          >
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="tutorial-steps-grid mt-1.5">
          {steps.map((st) => (
            <div
              key={st.num}
              className={`tutorial-step-chip ${st.done ? 'tut-done' : ''} ${
                st.num !== nextStep.num ? 'tutorial-secondary-mobile' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1 font-bold text-[10.5px]">
                  {st.done ? (
                    <CheckCircle2 size={12} className="text-emerald-600 flex-shrink-0" />
                  ) : (
                    <Circle size={12} className="opacity-50 flex-shrink-0" />
                  )}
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
      )}
    </div>
  );
};
