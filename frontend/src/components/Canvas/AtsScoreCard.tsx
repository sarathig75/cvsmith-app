import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { getAtsScores } from '../../services/dashboardService';
import type { AtsCheck, AtsPair, AtsScore } from '../../types';
import { ScoreGroups } from '../Common/ScoreGroups';
import { ScoreRing } from '../Common/ScoreRing';
import { Button } from '../Common/Button';
import { AtsTeaser } from './AtsTeaser';

/** How long after the last saved edit the score is worked out again. */
export const RESCORE_DELAY_MS = 1500;

/** fix_kind values the Canvas fixes by itself (docs/API_CONTRACT.md, "ATS score panel"). */
export const AUTOMATIC_FIXES = ['dates_format'];

/**
 * The ATS score panel on the Canvas. Closed it is one line ("ATS score 72/100 · 4 issues to fix"); open it shows the
 * ring, "Fix all" (automatic fixes) and the improvements slot, then one bar per group with its failing checks listed
 * (as on the Dashboard), the recommended first fix and "Check again". Without credits the list of checks is not sent:
 * a teaser and the free date fix take its place. `savedCount` goes up each time the canvas finishes saving: the score is then
 * worked out again a moment later, so it follows the user's edits. `flush` saves pending edits first when "Check
 * again" is clicked. `renderFix` gives the button for a failing check; `onFixAll` applies the automatic fixes.
 */
export function AtsScoreCard({
  ready,
  flush,
  savedCount = 0,
  improveSlot,
  renderFix,
  renderList,
  onFixAll,
  notice,
  suggestionsRound = 0,
}: {
  ready: boolean;
  flush?: () => Promise<unknown>;
  savedCount?: number;
  /** Extra buttons next to "Fix all" (none today: the suggestions sit under the checks they fix). */
  improveSlot?: ReactNode;
  renderFix?: (check: AtsCheck) => ReactNode;
  renderList?: ComponentProps<typeof ScoreGroups>['renderList'];
  onFixAll?: () => void;
  /** A message under the buttons (what "Fix all" did, with its Undo). */
  notice?: ReactNode;
  /** Counts the times suggestions were accepted. At each one the score just before it becomes the "before" score. */
  suggestionsRound?: number;
}) {
  // Always closed on load; it stays as the user leaves it while they use the fix buttons.
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const [pair, setPair] = useState<AtsPair | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  // A slow answer to an older request never replaces a newer one.
  const latest = useRef(0);
  const load = useCallback(() => {
    const mine = ++latest.current;
    setState('loading');
    getAtsScores().then(
      (p) => {
        if (mine !== latest.current) return;
        setPair(p);
        setState('idle');
      },
      () => {
        if (mine === latest.current) setState('failed');
      },
    );
  }, []);
  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  // Work the score out again after the canvas has been saved (savedCount stays 0 until the first save).
  useEffect(() => {
    if (!ready || savedCount === 0) return;
    const t = setTimeout(load, RESCORE_DELAY_MS);
    return () => clearTimeout(t);
  }, [savedCount, ready, load]);

  // "Before" is the uploaded file's score until suggestions are accepted; then it is the score just before they were
  // (read when the round changes, which is before the score is worked out again for the new text).
  const [baseline, setBaseline] = useState<number | null>(null);
  const currentScore = useRef<number | null>(null);
  currentScore.current = typeof pair?.after?.score === 'number' ? pair.after.score : null;
  useEffect(() => {
    setBaseline(suggestionsRound > 0 ? currentScore.current : null);
  }, [suggestionsRound]);

  const checkAgain = async () => {
    await flush?.();
    load();
  };

  const num = (s: AtsScore | null | undefined) => (typeof s?.score === 'number' ? s.score : null);
  if (!ready) return null;
  const after = pair?.after && typeof pair.after.score === 'number' ? pair.after : null;
  const before = baseline ?? num(pair?.before);
  const checks = Array.isArray(after?.checks) ? after.checks : [];
  const locked = !!after?.details_locked;
  const canFixAll = !locked && !!onFixAll && checks.some((c) => c.fix && c.fix_kind && AUTOMATIC_FIXES.includes(c.fix_kind));
  const issues = (after?.groups ?? []).reduce((n, g) => n + g.issues, 0);
  const summary = after
    ? issues > 0
      ? `· ${issues} issue${issues === 1 ? '' : 's'} to fix`
      : '· every check passes'
    : state === 'loading'
      ? '· checking…'
      : '';
  return (
    <section aria-label="ATS score" className="flex flex-col">
      {/* One line until the user opens it: the score and how many issues there are. */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        className={`flex w-full items-center gap-2.5 border border-slate-200 bg-white px-4 py-3 text-left hover:border-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand ${
          open ? 'rounded-t-md border-b-transparent' : 'rounded-md'
        }`}
      >
        <strong className="text-base font-semibold">
          ATS score{' '}
          {after ? (
            <>
              <span data-testid="ats-after">{after.score}</span>
              <small className="text-sm font-medium text-slate-600">/100</small>
            </>
          ) : (
            <span data-testid="ats-after-pending" className="text-slate-500">
              {state === 'loading' ? '…' : '–'}
            </span>
          )}
        </strong>
        <span className="flex-1 text-sm text-slate-600">{summary}</span>
        <span aria-hidden="true" className="text-base text-brand">
          {open ? '⌃' : '⌄'}
        </span>
      </button>
      {open && (
        <div id={panelId} className="flex flex-col gap-4 rounded-b-md border border-slate-200 bg-white p-5 md:p-6">
          {after && <ScoreRing score={after.score} size={110} label="ATS score" />}
          {before !== null && after && (
            <p className="text-center text-sm text-slate-600">
              {baseline !== null ? 'Before the suggestions' : 'Before your edits'}: <strong data-testid="ats-before">{before}</strong>
            </p>
          )}
          {(canFixAll || improveSlot) && (
            <div className="flex flex-col gap-2">
              {canFixAll && (
                <Button variant="secondary" onClick={onFixAll} fullWidth>
                  Fix all
                </Button>
              )}
              {improveSlot}
            </div>
          )}
          {notice}
          {after && <ScoreGroups score={after} expandAll={!locked} renderFix={renderFix} renderList={renderList} />}
          {locked && after?.teaser && <AtsTeaser teaser={after.teaser} onFreeFix={onFixAll} />}
          {!locked && after?.first_fix && (
            <p className="border-t border-slate-200 pt-3 text-sm text-slate-800">
              <strong>Recommended first fix:</strong> {after.first_fix.text} (+{after.first_fix.points})
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={checkAgain}
              disabled={state === 'loading'}
              className="text-sm font-medium text-brand hover:underline disabled:opacity-40"
            >
              {state === 'loading' ? 'Checking…' : 'Check again'}
            </button>
          </div>
          {state === 'failed' && (
            <p role="status" className="text-sm text-warning-text">
              We couldn&apos;t work out your score just now. Try again in a moment.
            </p>
          )}
          <p className="text-xs leading-relaxed text-slate-600">
            How well your CV is written for applicant tracking systems. It is our own checklist, not a promise about any employer&apos;s
            system. Checks that do not apply to your file are left out.
          </p>
        </div>
      )}
    </section>
  );
}
