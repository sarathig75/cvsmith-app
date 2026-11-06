import type { CvDraft } from '../types/cvDraft';

const MARK = /^\s*[•\-*·▪–]\s*/;
export const MIN_WORDS = 15;
export const MAX_WORDS = 30;
/** A professional summary has this many words at most (check A13, house-style rule 17). */
export const MAX_SUMMARY_WORDS = 100;

/** Words the way the checks count them: split on white space. */
export const wordCount = (text: string | undefined): number => (text ?? '').split(/\s+/).filter(Boolean).length;

/** The bullets of a description, as the ATS check reads them: marked lines, or every line if none is marked. */
export function bulletsOf(text: string | undefined): string[] {
  const lines = (text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const marked = lines.filter((l) => MARK.test(l)).map((l) => l.replace(MARK, '').trim()).filter(Boolean);
  return marked.length > 0 ? marked : lines;
}

export type LengthNote = { where: string; short: number; long: number };

/** Per job and project: how many bullets are under 15 or over 30 words (the "Bullets are 15 to 30 words" check). */
export function lengthNotes(draft: CvDraft): LengthNote[] {
  const notes: LengthNote[] = [];
  const add = (where: string, description: string | undefined) => {
    const words = bulletsOf(description).map((b) => b.split(/\s+/).length);
    const short = words.filter((n) => n < MIN_WORDS).length;
    const long = words.filter((n) => n > MAX_WORDS).length;
    if (short + long > 0) notes.push({ where, short, long });
  };
  for (const e of draft.experience) add([e.title, e.company].filter(Boolean).join(' at ') || 'A job', e.description);
  for (const e of draft.projects) add(e.name ? `Project: ${e.name}` : 'A project', e.description);
  return notes;
}
