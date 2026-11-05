import { lengthNotes, MAX_WORDS, MIN_WORDS } from '../../utils/bulletLengths';
import type { CvDraft } from '../../types/cvDraft';
import type { Phase } from './useSuggestedImprovements';

const plural = (n: number) => `${n} bullet${n === 1 ? '' : 's'}`;

/**
 * Under "Bullets are 15 to 30 words", once the suggestions have had their turn (none left to accept): the jobs whose bullets are still
 * outside the range. Suggestions only reword what is written, so a bullet of a few words needs the user's own facts.
 */
export function LengthNotes({ draft, phase, pending = 0 }: { draft: CvDraft; phase: Phase; pending?: number }) {
  // Only once there is nothing left for the suggestions to try: not while "Accept N" is still on offer.
  if (phase === 'idle' || phase === 'looking' || phase === 'applying' || pending > 0) return null;
  const notes = lengthNotes(draft);
  if (notes.length === 0) return null;
  return (
    <div className="text-sm text-slate-600" data-testid="length-notes">
      <p>Suggestions can only reword what you wrote. These need your own words:</p>
      <ul className="mt-1 list-disc pl-5">
        {notes.map((n) => (
          <li key={n.where}>
            {n.where}:{' '}
            {[
              n.short > 0 && `${plural(n.short)} under ${MIN_WORDS} words (add what you delivered or achieved)`,
              n.long > 0 && `${plural(n.long)} over ${MAX_WORDS} words (split or tighten)`,
            ]
              .filter(Boolean)
              .join('; ')}
          </li>
        ))}
      </ul>
    </div>
  );
}
