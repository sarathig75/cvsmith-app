import type { ReactNode } from 'react';
import type { AtsScore } from '../../types';
import { bandColor, ScoreRing } from '../Common/ScoreRing';
import { Spinner } from '../Common/Spinner';

/** The one score: the ring and a bar for each area (Completeness, Searchability, Writing, Job fit when there is a job). */
export function ScorePanel({ score, started, pending = false, note }: { score: AtsScore | null; started: number | null; pending?: boolean; note?: ReactNode }) {
  const groups = score && Array.isArray(score.groups) ? score.groups : [];
  const up = score && started !== null ? score.score - started : 0;
  return (
    <section aria-label="CV score" className="card">
      {score ? (
        <div className="flex flex-col items-center gap-5 sm:flex-row">
          <div className="shrink-0">
            <ScoreRing score={score.score} size={112} label="CV score" testId="guided-score" />
          </div>
          <ul className="flex w-full min-w-0 flex-col gap-2.5" aria-label="Score areas">
            {groups.map((g) => (
              <li key={g.key} className="grid grid-cols-[7.5rem_1fr_2.25rem] items-center gap-2 text-sm text-slate-700">
                <span>{g.label}</span>
                <div
                  role="progressbar"
                  aria-label={g.label}
                  aria-valuenow={g.percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-2 overflow-hidden rounded-full bg-slate-200"
                >
                  <div className="h-2 rounded-full" style={{ width: `max(${g.percent}%, 6px)`, background: bandColor(g.percent) }} />
                </div>
                <span className="text-right text-xs tabular-nums text-slate-500">{Math.round(g.percent)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm text-slate-600">
          {pending ? <><Spinner className="h-4 w-4" label="" /> Working out your score…</> : 'Your score appears once your CV has been read.'}
        </p>
      )}
      <p className="mt-3 min-h-[1.25rem] text-xs" data-testid="score-note">
        {note ?? (up > 0 ? <span className="font-mono text-success-text">+{up} since you started</span> : null)}
      </p>
    </section>
  );
}
