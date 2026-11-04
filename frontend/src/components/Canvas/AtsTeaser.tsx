import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { AtsTeaser as Teaser } from '../../types';
import { Button } from '../Common/Button';

/** Stands in for the rest of the fix text. It is not the real text: the server never sends it. */
const MASK = ' xxxxxxx xxxx xxxxxx xxx xxxxxxxx, xxxx xxx xxxxxx xx xxxx xxxxx.';

/**
 * What a user without credits sees under the score (docs/API_CONTRACT.md, "ATS score for users without credits"):
 * how many issues and points there are, the first words of the biggest fix with the rest masked, a button to get
 * credits, and the one free fix (the date format).
 */
export function AtsTeaser({ teaser, onFreeFix }: { teaser: Teaser; onFreeFix?: () => void }) {
  const others = Math.max(teaser.issues - (teaser.fix_preview ? 1 : 0), 0);
  const lock: ReactNode = teaser.fix_preview
    ? `The rest of this fix${others > 0 ? ` and the other ${others}` : ''} ${others > 0 ? 'are' : 'is'} shown while you have credits.`
    : 'What to change is shown while you have credits.';
  return (
    <div className="flex flex-col gap-4" data-testid="ats-teaser">
      {teaser.issues > 0 && (
        <div className="flex flex-col gap-3 rounded-md bg-brand-light p-4">
          <strong className="text-base font-semibold">
            {teaser.issues} issue{teaser.issues === 1 ? '' : 's'} found. Fixing {teaser.issues === 1 ? 'it' : 'them'} can add up to{' '}
            <span className="font-mono font-medium">+{teaser.points}</span> points.
          </strong>
          {teaser.fix_preview && (
            <div className="flex flex-col gap-1 rounded-sm border border-slate-200 bg-white px-3.5 py-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Biggest fix{teaser.group ? ` · ${teaser.group}` : ''} · <span className="font-mono">+{teaser.fix_points}</span>
              </span>
              <p className="text-sm">
                {teaser.fix_preview}
                <span aria-hidden="true" className="select-none text-slate-600 blur-[5px]">
                  {MASK}
                </span>
              </p>
            </div>
          )}
          <p className="flex items-center gap-2 text-sm text-slate-600">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className="h-4 w-4 shrink-0" aria-hidden="true">
              <rect x="3" y="7" width="10" height="7" rx="1.5" />
              <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
            </svg>
            {lock}
          </p>
          <Link
            to="/pricing"
            className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-brand px-4 py-2.5 font-semibold text-white hover:bg-brand-dark"
          >
            Get 20 credits · Rs. 149 + GST
          </Link>
          <span className="text-xs text-slate-600">
            Use the credits for AI suggestions to improve your CV. Credits have no expiry date.
          </span>
        </div>
      )}
      {teaser.free_fix === 'dates_format' && onFreeFix && (
        <div className="flex flex-col gap-2 rounded-md border border-dashed border-slate-300 p-3.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-success-text">Free fix</span>
          <p className="text-sm text-slate-600">
            <strong className="font-semibold text-slate-900">Your CV mixes date formats</strong>, for example &ldquo;Mar 2021&rdquo; in one job
            and &ldquo;2019&rdquo; in another. Using the same format everywhere raises your score. This fix shows the year only on every
            date.
          </p>
          <div>
            <Button size="sm" variant="secondary" onClick={onFreeFix}>
              Show years only on every date
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
