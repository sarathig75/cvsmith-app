import type { AtsCheck } from '../../types';
import type { CvDraft, Entry } from '../../types/cvDraft';
import { bulletsOf } from '../../utils/bulletLengths';
import { bulletKey } from '../../utils/rewritten';
import type { Settled } from '../../utils/rewritten';
import type { Target } from './guideOptions';

/** The short questions of "the details only you know" (docs/GUIDED_CANVAS_PLAN.md, stage 9). Each fixes one check. */
export type ContactField = 'name' | 'email' | 'phone' | 'location' | 'link';
export type DetailStep =
  | { kind: 'contact'; missing: ContactField[] }
  | { kind: 'job'; id: string; label: string; missing: ('title' | 'company')[] }
  | { kind: 'dates'; id: string; label: string }
  | { kind: 'styles'; ids: string[] }
  | { kind: 'numbers'; label: string; target: Target; bullets: { n: number; text: string }[] }
  // "Add what is missing": skills and education are typed in (free); a role with no description is written from answers.
  | { kind: 'skills'; have: number } // have: skills already listed (fewer than five still cost points)
  | { kind: 'education' }
  | { kind: 'role'; label: string; target: Target };

/** Which check each kind of step fixes. */
export const STEP_CHECK: Record<DetailStep['kind'], string> = {
  contact: 'A3', job: 'A12', dates: 'A5', styles: 'A5', numbers: 'A7', skills: 'C2', education: 'C3', role: 'A7',
};

const gainOf = (c: AtsCheck | undefined) => (c ? Math.max(Math.round(c.max - c.points), 0) : 0);

/**
 * What answering one question could add to the score: the points of the check it fixes, shared by the questions that fix the same
 * check (three dates questions share the points of "Consistent dates"). "Standard section headings" comes with the skills and
 * education questions, on the last of them. null when the points are not known (no credits) or the check already passes.
 */
export function stepGain(step: DetailStep, steps: DetailStep[], checks: AtsCheck[], scale = 1): number | null {
  const of = (id: string) => gainOf(checks.find((c) => c.id === id && c.fix));
  const sharing = (kinds: DetailStep['kind'][]) => Math.max(steps.filter((s) => kinds.includes(s.kind)).length, 1);
  let total = 0;
  switch (step.kind) {
    case 'contact': total = of('A3'); break;
    case 'job': total = of('A12') / sharing(['job']); break;
    case 'dates':
    case 'styles': total = of('A5') / sharing(['dates', 'styles']); break;
    case 'numbers': total = of('A7') / sharing(['numbers']); break;
    case 'skills': total = of('C2') + (steps.some((s) => s.kind === 'education') ? 0 : of('A2')); break;
    case 'education': total = of('C3') + of('A2'); break;
    default: return null; // a role description: its confirm screen shows the predicted score
  }
  const n = Math.round(total * scale);
  return n > 0 ? n : null;
}

const MAX_BULLETS_ASKED = 5;
const YEAR = /\b(19|20)\d{2}\b/g;
const MONTHS = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/gi;
/** A number, percentage or currency amount; a year used as a date does not count (as the check A7 reads it). */
export const hasMetric = (bullet: string) => {
  const text = bullet.replace(YEAR, ' ').replace(MONTHS, ' ');
  return /\d/.test(text) || /[%$£€₹]/.test(text);
};

const filled = (e: Entry) => !!(e.title?.trim() || e.company?.trim() || e.description?.trim() || e.start || e.end);
const who = (e: Entry) => [e.title, e.company].filter(Boolean).join(' at ') || 'A job';
const month = (v: string) => (/^\d{4}-(0[1-9]|1[0-2])/.test(v) ? v.slice(0, 7) : /^\d{4}/.test(v) ? v.slice(0, 4) : '');
const isYearOnly = (v: string) => /^\d{4}$/.test(v);

/** Roles with a date problem: no start, no end (unless current), or ending before they start. */
export function roleDateProblem(e: Entry): boolean {
  const start = month(e.start ?? '');
  const end = month(e.end ?? '');
  if (!start) return true;
  if (e.current !== 'true' && !end) return true;
  return !!end && end.slice(0, 4) + (end.slice(5) || '01') < start.slice(0, 4) + (start.slice(5) || '01');
}

/** The steps the CV calls for, in the order they are asked: free ones first, then the numbers (they use a credit). */
export function detailSteps(draft: CvDraft, settled: Settled = {}): DetailStep[] {
  const steps: DetailStep[] = [];
  const p = draft.personal;
  const missing: ContactField[] = [];
  if (!p.name.trim()) missing.push('name');
  if (!p.email.trim()) missing.push('email');
  if (!p.phone.trim()) missing.push('phone');
  if (!p.location.trim()) missing.push('location');
  if (!p.linkedin.trim() && !p.portfolio.trim()) missing.push('link');
  if (missing.length) steps.push({ kind: 'contact', missing });

  const roles = draft.experience.filter(filled);
  for (const e of roles) {
    const gaps = (['title', 'company'] as const).filter((k) => !e[k]?.trim());
    if (gaps.length) steps.push({ kind: 'job', id: e.id, label: who(e), missing: [...gaps] });
  }
  for (const e of roles) if (roleDateProblem(e)) steps.push({ kind: 'dates', id: e.id, label: who(e) });

  // Dates are all there but written in two styles (some "2019", some "2019-03").
  if (!roles.some(roleDateProblem)) {
    const given = [...roles.flatMap((e) => [e.start, e.current === 'true' ? '' : e.end]), ...draft.education.flatMap((e) => [e.start, e.end])]
      .map((v) => v ?? '')
      .filter(Boolean);
    if (given.some(isYearOnly) && given.some((v) => !isYearOnly(v))) {
      const ids = [...roles, ...draft.education].filter((e) => [e.start, e.end].some((v) => v && isYearOnly(v))).map((e) => e.id);
      steps.push({ kind: 'styles', ids });
    }
  }

  // Numbers: only when fewer than 40% of the bullets have one (the check passes from there), per job or project.
  const all = [...draft.experience, ...draft.projects].flatMap((e) => bulletsOf(e.description));
  if (all.length > 0 && all.filter(hasMetric).length / all.length < 0.4) {
    const add = (field: 'experience' | 'projects', e: Entry, label: string) => {
      const bullets = bulletsOf(e.description)
        .map((text, i) => ({ n: i + 1, text }))
        .filter((b) => !hasMetric(b.text) && !settled[bulletKey(b.text)]) // not one the user left empty or numbers could not help
        .slice(0, MAX_BULLETS_ASKED);
      if (!e.description?.trim() || bullets.length === 0) return;
      steps.push({
        kind: 'numbers', label, bullets,
        target: {
          label,
          request: { field, entry_id: e.id, text: e.description, context: field === 'experience' ? { title: e.title ?? '', company: e.company ?? '' } : { title: e.name ?? '' } },
        },
      });
    };
    for (const e of draft.experience) add('experience', e, who(e));
    for (const e of draft.projects) add('projects', e, e.name ? `Project: ${e.name}` : 'A project');
  }
  return steps;
}

/** Every date to its year, marked "years only": the one style the checks accept when months are not known. */
export function yearOnlyEverywhere(draft: CvDraft): Pick<CvDraft, 'experience' | 'education'> {
  const year = (v: string | undefined) => (v ? v.slice(0, 4) : '');
  const fix = (e: Entry): Entry => ({ ...e, start: year(e.start), end: year(e.end), yearOnly: 'true' });
  return { experience: draft.experience.map(fix), education: draft.education.map(fix) };
}
