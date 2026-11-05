import type { ReactNode } from 'react';
import type { AtsCheck } from '../../types';
import type { CvDraft } from '../../types/cvDraft';
import type { ItemOptions } from '../Common/ScoreGroups';
import { Button } from '../Common/Button';
import { LengthNotes } from './LengthNotes';
import { AcceptImprovements } from './useSuggestedImprovements';
import type { Improvements } from './useSuggestedImprovements';

const tagClass = 'mb-2 inline-block rounded-full px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider';

/** Checks that open a job description for the user to edit: one "Go to work experience" button serves them all. */
const needsExperience = (c: AtsCheck) => c.fix_kind === 'improve_wording' || c.fix_kind === 'go_experience';

/**
 * The failing Writing checks in two boxes (docs/API_CONTRACT.md, "Suggestions meet the ATS checks"):
 * "Our suggestions fix these" with the one Accept button, then what needs the user. The suggestions rewrite whole job
 * descriptions, so the verb, filler and length checks are fixed together; once they have run (or have nothing to
 * offer) the checks still failing are for the user, with the jobs named.
 */
export function writingChecks({
  failing,
  item,
  imp,
  draft,
  goExperience,
}: {
  failing: AtsCheck[];
  item: (c: AtsCheck, opts?: ItemOptions) => ReactNode;
  imp: Improvements;
  draft: CvDraft;
  goExperience: () => void;
}): ReactNode {
  const wording = failing.filter((c) => c.fix_kind === 'improve_wording');
  const closed = imp.phase === 'applied' || imp.phase === 'refused' || imp.phase === 'undone';
  const offering =
    imp.phase === 'idle' || imp.phase === 'looking' || imp.phase === 'applying' || (imp.phase === 'done' && imp.count > 0);
  const showSuggestions = offering && wording.length > 0;
  const mine = showSuggestions ? wording : [];
  const yours = failing.filter((c) => !mine.includes(c));
  return (
    <>
      {showSuggestions && (
        <div className="rounded-md border border-slate-200 bg-slate-100 p-3" data-testid="suggestions-box">
          <span className={`${tagClass} bg-brand-light text-brand`}>Our suggestions fix these</span>
          <ul className="mb-3 flex flex-col gap-2" aria-label="Fixed by suggestions">
            {mine.map((c) => item(c, { fix: false }))}
          </ul>
          <AcceptImprovements imp={imp} />
          {imp.count > 0 && (
            <p className="mt-2 text-xs text-slate-500">
              Rewrites {imp.count} job description{imp.count === 1 ? '' : 's'}, so all of these are improved together. One
              credit per description, {imp.count} in all.
            </p>
          )}
        </div>
      )}
      {closed && (
        <div className="rounded-md border border-slate-200 bg-slate-100 p-3" data-testid="suggestions-applied">
          <span className={`${tagClass} bg-success-bg text-success-text`}>Suggestions applied</span>
          <AcceptImprovements imp={imp} />
        </div>
      )}
      {yours.length > 0 && (
        <div className="rounded-md border border-dashed border-slate-200 p-3" data-testid="needs-you">
          <span className={`${tagClass} bg-warning-bg text-warning-text`}>Needs you</span>
          <ul className="mb-3 flex flex-col gap-3" aria-label="Needs you">
            {yours.map((c) =>
              item(c, {
                fix: !needsExperience(c),
                below: c.id === 'A9' ? <LengthNotes draft={draft} /> : undefined,
              }),
            )}
          </ul>
          {yours.some(needsExperience) && (
            <Button size="sm" variant="secondary" onClick={goExperience}>
              Go to work experience
            </Button>
          )}
        </div>
      )}
    </>
  );
}
