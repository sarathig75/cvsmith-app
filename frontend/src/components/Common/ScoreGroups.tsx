import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import type { AtsCheck, AtsScore } from '../../types';
import { scoreScale, toScorePoints } from '../../utils/scorePoints';
import { bandColor } from './ScoreRing';

/**
 * One bar per group of checks: earned points over the group's maximum. "N issues to fix" opens only that group's
 * failing checks (collapsed by default), each with its points, what to change and, if `renderFix` gives one, a
 * button. With `interactive` off (a card that is itself a link) the count is plain text; with `expandAll` every group's
 * failing checks are listed under its bar, so a card that cannot open anything still says what to fix.
 */
/** Points a failing check would add: what it is worth minus what it has earned. */
export const gain = (c: AtsCheck) => Math.max(Math.round(c.max - c.points), 0);

export type ItemOptions = { fix?: boolean; below?: ReactNode; points?: number };

export function ScoreGroups({
  score,
  interactive = true,
  expandAll = false,
  renderFix,
  renderList,
}: {
  score: AtsScore;
  interactive?: boolean;
  expandAll?: boolean;
  renderFix?: (check: AtsCheck) => ReactNode;
  /** Lays out one group's failing checks itself (the Canvas splits Writing into "ours to fix" and "needs you").
   *  `item` draws one check; return undefined to keep the plain list. */
  renderList?: (groupKey: string, failing: AtsCheck[], item: (c: AtsCheck, opts?: ItemOptions) => ReactNode) => ReactNode;
}) {
  const base = useId();
  const [open, setOpen] = useState<string[]>([]);
  const groups = Array.isArray(score.groups) ? score.groups : [];
  const scale = scoreScale(score.checks ?? []); // the "+N" are score points, not check points
  // Without credits the list of checks is not sent: the count is plain text and there is nothing to open.
  const openable = interactive && !score.details_locked && !expandAll;
  if (groups.length === 0) return null;
  const item = (c: AtsCheck, opts: ItemOptions = {}) => {
    const points = opts.points ?? toScorePoints(gain(c), scale);
    return (
    <li key={c.id} className="text-xs text-slate-700">
      <div className="flex items-baseline gap-2">
        <span className="w-10 shrink-0 font-mono font-semibold text-success-text" aria-label={`${points} points to gain`}>
          +{points}
        </span>
        <span className="font-medium text-slate-800">{c.label}</span>
      </div>
      {c.fix && <p className="ml-12 mt-0.5 text-slate-600">{c.fix}</p>}
      {opts.below && <div className="ml-12 mt-1.5">{opts.below}</div>}
      {renderFix && opts.fix !== false && <div className="ml-12 mt-1.5">{renderFix(c)}</div>}
    </li>
    );
  };
  const toggle = (key: string) => setOpen((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]));
  return (
    <div className="flex flex-col gap-3.5">
      {groups.map((g) => {
        const failing = score.checks.filter((c) => c.group === g.key && c.fix);
        const expanded = (expandAll && g.issues > 0) || (openable && open.includes(g.key));
        const panelId = `${base}-${g.key}`;
        return (
          <div key={g.key} className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex items-baseline gap-2">
                <span className="text-sm text-slate-900">{g.label}</span>
                <span className="text-xs" style={{ color: bandColor(g.percent) }} data-testid={`pct-${g.key}`}>
                  {Math.round(g.percent)}%
                </span>
              </span>
              {g.issues === 0 ? (
                <span className="text-sm text-success-text">All good</span>
              ) : openable ? (
                <button
                  type="button"
                  onClick={() => toggle(g.key)}
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  aria-label={`${g.issues} issue${g.issues === 1 ? '' : 's'} to fix in ${g.label}`}
                  className="text-sm text-brand-dark hover:underline"
                >
                  {g.issues} issue{g.issues === 1 ? '' : 's'} to fix {expanded ? '⌃' : '›'}
                </button>
              ) : (
                <span className="text-sm text-brand-dark">
                  {g.issues} issue{g.issues === 1 ? '' : 's'} to fix
                </span>
              )}
            </div>
            <div
              role="progressbar"
              aria-label={g.label}
              aria-valuenow={g.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2.5 overflow-hidden rounded-full bg-slate-200"
            >
              {/* A group at 0% still shows a sliver in its level colour, with the percentage beside its name. */}
              <div className="h-2.5" style={{ width: `max(${g.percent}%, 6px)`, background: bandColor(g.percent) }} />
            </div>
            {expanded &&
              (() => {
                const custom = renderList?.(g.key, failing, item);
                return custom !== undefined ? (
                  <div id={panelId} className="mt-1 flex flex-col gap-3">
                    {custom}
                  </div>
                ) : (
                  <ul id={panelId} className="mt-1 flex flex-col gap-3" aria-label={`${g.label} issues`}>
                    {failing.map((c) => item(c))}
                  </ul>
                );
              })()}
          </div>
        );
      })}
    </div>
  );
}
