import type { ReactNode } from 'react';
import type { CvStrength } from '../../types';
import { bandColor } from './ScoreRing';

type Section = CvStrength['sections'][number];

/**
 * CV strength areas to improve, in the style of the ATS list: a bar per area, then each issue with the points it adds,
 * what to change and a button (`renderGo`) to the place in the Canvas where it is fixed. Complete areas are not listed.
 */
export function StrengthAreas({
  sections,
  renderGo,
}: {
  sections: Section[];
  renderGo?: (target: string, label: string) => ReactNode;
}) {
  const open = sections.filter((s) => !s.complete);
  return (
    <div className="flex flex-col gap-3.5">
      {open.map((s) => {
        const p = s.max > 0 ? Math.round((s.points / s.max) * 100) : 0;
        const issues = s.issues ?? [];
        return (
          <div key={s.key} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex items-baseline gap-2">
                <span className="text-sm text-slate-900">{s.label}</span>
                <span className="text-xs" style={{ color: bandColor(p) }}>
                  {p}%
                </span>
              </span>
              {issues.length > 0 && (
                <span className="text-sm text-brand-dark">
                  {issues.length} issue{issues.length === 1 ? '' : 's'} to fix
                </span>
              )}
            </div>
            <div
              role="progressbar"
              aria-label={`CV strength: ${s.label}`}
              aria-valuenow={p}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2.5 overflow-hidden rounded-full bg-slate-200"
            >
              <div className="h-2.5" style={{ width: `max(${p}%, 6px)`, background: bandColor(p) }} />
            </div>
            {issues.length > 0 ? (
              <ul className="mt-1 flex flex-col gap-3" aria-label={`${s.label} issues`}>
                {issues.map((i, n) => (
                  <li key={`${i.label}-${n}`} className="text-xs text-slate-700">
                    <div className="flex items-baseline gap-2">
                      <span className="w-10 shrink-0 font-mono font-semibold text-success-text" aria-label={`${i.points} points to gain`}>
                        +{i.points}
                      </span>
                      <span className="font-medium text-slate-800">{i.label}</span>
                    </div>
                    <p className="ml-12 mt-0.5 text-slate-600">{i.advice}</p>
                    {renderGo && <div className="ml-12 mt-1.5">{renderGo(i.target, i.label)}</div>}
                  </li>
                ))}
              </ul>
            ) : (
              s.advice && <p className="text-xs text-slate-600">{s.advice}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
