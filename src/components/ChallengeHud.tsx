import React from 'react';
import type { ChallengeRuntimeState } from '../types/simulation';
import { CHALLENGE_LEVELS } from '../data/challenges';
import { Play, Square, Trophy, Star, CheckCircle2, XCircle, ChevronRight } from 'lucide-react';

interface ChallengeHudProps {
  challengeState: ChallengeRuntimeState;
  completedChallenges: Record<string, number>;
  onSelectChallenge: (id: string) => void;
  onStartWave: () => void;
  onStopWave: () => void;
}

export const ChallengeHud: React.FC<ChallengeHudProps> = ({
  challengeState,
  completedChallenges,
  onSelectChallenge,
  onStartWave,
  onStopWave,
}) => {
  const ch = CHALLENGE_LEVELS.find((c) => c.id === challengeState.challengeId) ?? CHALLENGE_LEVELS[0];
  const nextCh = CHALLENGE_LEVELS.find((c) => c.level === ch.level + 1);
  const progressPct = Math.min(100, (challengeState.elapsedMs / challengeState.durationMs) * 100);
  const remSec = Math.max(0, (challengeState.durationMs - challengeState.elapsedMs) / 1000).toFixed(1);

  return (
    <div className="challenge-hud">
      <div className="challenge-hud-top">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="challenge-level-pill">
            <Trophy size={11} /> LVL {ch.level} · {ch.difficulty}
          </span>
          <select
            value={ch.id}
            onChange={(e) => onSelectChallenge(e.target.value)}
            className="pixel-select"
            style={{ padding: '3px 6px' }}
          >
            {CHALLENGE_LEVELS.map((lv) => {
              const stars = completedChallenges[lv.id] ?? 0;
              const starStr = stars > 0 ? ` ${'★'.repeat(stars)}` : '';
              return (
                <option key={lv.id} value={lv.id}>
                  #{lv.level} {lv.title} ({lv.difficulty}){starStr}
                </option>
              );
            })}
          </select>
          <span className="text-[11px] font-semibold">
            {ch.brief}{' '}
            <span className="opacity-70 font-normal">
              <b>Hint:</b> {ch.hint}
            </span>
          </span>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {challengeState.status === 'running' ? (
            <button type="button" className="pixel-btn pixel-btn-xs pixel-btn-red" onClick={onStopWave}>
              <Square size={11} /> Stop ({remSec}s)
            </button>
          ) : (
            <button type="button" className="pixel-btn pixel-btn-xs pixel-btn-emerald" onClick={onStartWave}>
              <Play size={11} /> {challengeState.status === 'idle' ? 'Start SLA Wave' : 'Retry Wave'}
            </button>
          )}
          {challengeState.status === 'passed' && nextCh && (
            <button
              type="button"
              className="pixel-btn pixel-btn-xs pixel-btn-sky"
              onClick={() => onSelectChallenge(nextCh.id)}
            >
              Next Lvl <ChevronRight size={12} />
            </button>
          )}
        </div>
      </div>

      {/* Live SLA Checks & Result Banner */}
      <div className="challenge-hud-checks">
        {challengeState.checks.map((ck) => (
          <div key={ck.label} className={`sla-chip ${ck.passed ? 'sla-pass' : 'sla-pending'}`}>
            {ck.passed ? <CheckCircle2 size={11} /> : <XCircle size={11} />}
            <span>{ck.label}:</span>
            <b>
              {ck.currentText} / {ck.targetText}
            </b>
          </div>
        ))}

        {challengeState.status === 'running' && (
          <div className="challenge-wave-bar">
            <div className="challenge-wave-fill" style={{ width: `${progressPct}%` }} />
          </div>
        )}

        {challengeState.status === 'passed' && (
          <div className="challenge-result-pill result-pass">
            <span className="flex items-center gap-0.5">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  size={12}
                  fill={s <= challengeState.starsEarned ? '#facc15' : 'transparent'}
                  color={s <= challengeState.starsEarned ? '#ca8a04' : '#94a3b8'}
                />
              ))}
            </span>
            <span>PASSED!</span>
          </div>
        )}

        {challengeState.status === 'failed' && (
          <div className="challenge-result-pill result-fail">FAILED — Tweak wiring & retry!</div>
        )}
      </div>
    </div>
  );
};
