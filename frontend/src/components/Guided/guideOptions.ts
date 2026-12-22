import type { AtsCheck, AtsScore, SuggestionRequest } from '../../types';
import type { CvDraft, Entry } from '../../types/cvDraft';
import { gain } from '../Common/ScoreGroups';
import { MAX_SUMMARY_WORDS, wordCount } from '../../utils/bulletLengths';
import type { WeakBullet } from '../../services/suggestionService';
import { scoreScale } from '../../utils/scorePoints';
import { hashText, rewriteKey, weakKey } from '../../utils/rewritten';
import type { Settled } from '../../utils/rewritten';
import { detailSteps, STEP_CHECK } from './detailSteps';
import type { DetailStep } from './detailSteps';

/** One thing the guided Canvas can offer (docs/GUIDED_CANVAS_PLAN.md, section 4). */
export type GuideOption = {
  id: 'jobs' | 'summary' | 'headline' | 'missing' | 'details' | 'spelling' | 'needs';
  title: string;
  description: string;
  /** The most the checks it fixes could add ("up to +N"); null when the details of the score are not available. */
  gain: number | null;
  /** 'rewrite': we write it and the user confirms. 'session': a run of short questions ("Add what is missing", "the details only you know"). 'needs': the rest, in the Advanced editor. */
  kind: 'rewrite' | 'session' | 'needs';
  /** For a rewrite: the texts to rewrite, one confirm screen each. */
  targets: Target[];
  /** For 'needs': the failing checks and the Canvas section to open for the first. */
  checks: AtsCheck[];
  goTo?: string;
  /** For 'session': the short questions, in order (free unless they write something: a role description, numbers). */
  steps?: DetailStep[];
};

/** `bullet`: this target is one bullet of a description (request.text is the bullet), and why it holds back a check. */
export type Target = { label: string; request: SuggestionRequest; bullet?: { reasons: string[]; kinds: string[] } };

/** At most this many bullets are asked about per job in one pass (the rest come back on the next pass). */
export const MAX_BULLETS_PER_JOB = 5;

/**
 * The bullets of one job or project still to improve, as listed and still in its description. A skipped one comes back; one we
 * could not improve (settled) does not: the user is not shown what we cannot help with.
 */
export function bulletTargets(draft: CvDraft, entryId: string | null, weak: WeakBullet[], settled: Settled = {}): Target[] {
  const entry = [...draft.experience, ...draft.projects].find((e) => e.id === entryId);
  if (!entry) return [];
  const label = entry.name ? `Project: ${entry.name}` : [entry.title, entry.company].filter(Boolean).join(' at ') || 'A job';
  return weak
    .filter((b) => b.entry_id === entryId && settled[weakKey(b.text)] === undefined && (entry.description ?? '').includes(b.text))
    .slice(0, MAX_BULLETS_PER_JOB)
    .map((b) => ({
      label,
      request: { field: b.field, entry_id: entryId, text: b.text, context: { title: entry.title ?? entry.name ?? '', company: entry.company ?? '' }, fix: b.kinds },
      bullet: { reasons: b.reasons, kinds: b.kinds },
    }));
}

/**
 * "Improve your job descriptions": per job, the rewrite of its description when that is still open, then the bullets of that
 * job that still hold back a check. A job whose description is settled (applied, or found fine) goes straight to its bullets.
 * A job whose description is still open gets its bullets after the rewrite, when they are listed again for the new text.
 */
export function jobQueue(draft: CvDraft, settled: Settled = {}, weak: WeakBullet[] = []): Target[] {
  const open = new Map(descriptionTargets(draft, settled).map((t) => [t.request.entry_id, t]));
  const queue: Target[] = [];
  for (const e of [...draft.experience, ...draft.projects]) {
    const rewrite = open.get(e.id);
    if (rewrite) queue.push(rewrite);
    else queue.push(...bulletTargets(draft, e.id, weak, settled));
  }
  return queue;
}

const WORDING = ['A6', 'A8', 'A9', 'A10'];
const NEEDS_KINDS = ['go_contact', 'go_skills', 'go_education', 'go_experience', 'go_sections', 'dates_format'];
const SECTION_OF: Record<string, string> = {
  go_contact: 'personal', go_skills: 'skills', go_education: 'education',
  go_experience: 'experience', go_sections: 'experience', dates_format: 'experience',
};

/** The section of the Advanced editor where a failing check is fixed. */
export const sectionOf = (c: AtsCheck): string => SECTION_OF[c.fix_kind ?? ''] ?? 'experience';

/** The job and project descriptions, in the order they are rewritten. */
export function descriptionTargets(draft: CvDraft, settled: Settled = {}): Target[] {
  const targets: Target[] = [];
  const open = (e: Entry) => !!e.description?.trim() && settled[rewriteKey(e.id)] !== hashText(e.description); // not applied or found fine already
  for (const e of draft.experience) {
    if (!open(e)) continue;
    const who = [e.title, e.company].filter(Boolean).join(' at ');
    targets.push({
      label: who || 'A job',
      request: { field: 'experience', entry_id: e.id, text: e.description, context: { title: e.title ?? '', company: e.company ?? '' } },
    });
  }
  for (const e of draft.projects) {
    if (!open(e)) continue;
    targets.push({
      label: e.name ? `Project: ${e.name}` : 'A project',
      request: { field: 'projects', entry_id: e.id, text: e.description, context: { title: e.name ?? '' } },
    });
  }
  return targets;
}

/** Jobs and projects with a title or name but no description: we ask what the user did and write it from the answers. */
export function emptyTargets(draft: CvDraft): Target[] {
  const targets: Target[] = [];
  for (const e of draft.experience) {
    if (e.description?.trim() || !(e.title || e.company)) continue;
    targets.push({
      label: [e.title, e.company].filter(Boolean).join(' at '),
      request: { field: 'experience', entry_id: e.id, text: '', context: { title: e.title ?? '', company: e.company ?? '' } },
    });
  }
  for (const e of draft.projects) {
    if (e.description?.trim() || !e.name) continue;
    targets.push({ label: `Project: ${e.name}`, request: { field: 'projects', entry_id: e.id, text: '', context: { title: e.name } } });
  }
  return targets;
}

const hasExperience = (d: CvDraft) => d.experience.some((e) => e.title || e.company || e.description?.trim());

/**
 * The options for what to improve, biggest first. They come from the CV itself and, when the score has its details (the
 * user has credits), from the failing checks, which also give the points each could add.
 */
export function guideOptions(score: AtsScore | null, draft: CvDraft, settled: Settled = {}, weak: WeakBullet[] = []): GuideOption[] {
  const checks = score && !score.details_locked && Array.isArray(score.checks) ? score.checks : null;
  const failing = (ids: string[]) => (checks ?? []).filter((c) => ids.includes(c.id) && c.fix);
  // Points in the menu are score points (see scorePoints.ts), and never more than what is left to 100.
  const scale = checks ? scoreScale(checks) : 1;
  const left = score ? Math.max(100 - score.score, 0) : 100;
  // Not rounded yet: the options share out whole numbers together at the end (shareOut), so they never add up to more than `left`.
  const sum = (cs: AtsCheck[]) => Math.min(cs.reduce((n, c) => n + gain(c), 0) * scale, left);
  const options: GuideOption[] = [];

  const jobs = jobQueue(draft, settled, weak);
  const rewrites = jobs.filter((t) => !t.bullet).length;
  const wording = failing(WORDING);
  if (jobs.length > 0 && (checks === null || wording.length > 0)) {
    options.push({
      id: 'jobs', kind: 'rewrite', title: 'Improve your job descriptions',
      description: rewrites > 0
        ? `${rewrites} ${rewrites === 1 ? 'description' : 'descriptions'}: bullets of the right length, varied opening verbs, no filler.`
          + ' Then any bullets that still need work, one at a time.'
        : `${jobs.length} ${jobs.length === 1 ? 'bullet' : 'bullets'} still need work: length, opening verb or filler. One at a time.`,
      gain: checks ? sum(wording) : null, targets: jobs, checks: wording,
    });
  }

  const summaryWords = wordCount(draft.summary);
  if (summaryWords > MAX_SUMMARY_WORDS) {
    options.push({
      id: 'summary', kind: 'rewrite', title: 'Shorten your summary',
      description: `It has ${summaryWords} words. A summary works best at ${MAX_SUMMARY_WORDS} or fewer.`,
      gain: checks ? sum(failing(['A13'])) : null,
      targets: [{ label: 'Professional summary', request: { field: 'summary', text: draft.summary } }], checks: failing(['A13']),
    });
  } else if (!draft.summary.trim() && hasExperience(draft) && (checks === null || failing(['C1']).length > 0)) {
    options.push({
      id: 'summary', kind: 'rewrite', title: 'Write your professional summary',
      description: 'You have none yet. We write a short one from your work experience, using only what is in your CV.',
      gain: checks ? sum(failing(['C1'])) : null,
      targets: [{ label: 'Professional summary', request: { field: 'summary', text: '' } }], checks: failing(['C1']),
    });
  }

  if (!draft.personal.headline.trim() && hasExperience(draft) && (checks === null || failing(['C4']).length > 0)) {
    options.push({
      id: 'headline', kind: 'rewrite', title: 'Write your headline',
      description: 'The line under your name that says what you do. We write it from your latest role.',
      gain: checks ? sum(failing(['C4'])) : null,
      targets: [{ label: 'Headline', request: { field: 'headline', text: '' } }], checks: failing(['C4']),
    });
  }

  const empty = emptyTargets(draft);
  const noSkills = draft.skills.length === 0;
  const noEducation = draft.education.length === 0;
  const roleFail = failing([...WORDING, 'A7']);
  const skillsFail = failing(['C2']);
  const eduFail = failing(['C3']);
  const asksRoles = empty.length > 0;
  // Fewer than 5 skills still costs points (C2), so "add more" is a question too, not a link to the Advanced editor.
  const asksSkills = (noSkills && (checks === null || skillsFail.length > 0)) || (draft.skills.length > 0 && skillsFail.length > 0);
  const asksEducation = noEducation && (checks === null || eduFail.length > 0);
  if (asksRoles || asksSkills || asksEducation) {
    const gaps = [
      asksRoles && `${empty.length === 1 ? 'one role has' : `${empty.length} roles have`} no description`,
      asksSkills && (noSkills ? 'your skills list is empty' : `you have ${draft.skills.length} ${draft.skills.length === 1 ? 'skill' : 'skills'} and five or more count fully`),
      asksEducation && 'you have no education listed',
    ].filter(Boolean) as string[];
    const text = gaps.join(' and ');
    // "Standard section headings" fails while the CV we generate has no Skills or Education heading: the template prints a
    // section only when it has something in it, so adding the missing skills or education is what fixes that check too.
    const headingsFail = asksSkills || asksEducation ? failing(['A2']) : [];
    const handledChecks = [...(asksRoles ? roleFail : []), ...(asksSkills ? skillsFail : []), ...(asksEducation ? eduFail : []), ...headingsFail];
    const missingSteps: DetailStep[] = [
      ...(asksSkills ? [{ kind: 'skills', have: draft.skills.length } as DetailStep] : []),
      ...(asksEducation ? [{ kind: 'education' } as DetailStep] : []),
      ...(asksRoles ? empty.map((t) => ({ kind: 'role', label: t.label, target: t }) as DetailStep) : []),
    ];
    options.push({
      id: 'missing', kind: 'session', title: 'Add what is missing',
      description: `${text.charAt(0).toUpperCase()}${text.slice(1)}. We will ask you a few questions.`
        + (asksRoles ? ' Skills and education are free; each role description uses 1 credit after you confirm it.' : ' All free.'),
      gain: checks ? sum(handledChecks) : null, targets: [], checks: handledChecks, steps: missingSteps,
    });
  }

  // The details only the user knows: a short session of questions (contact, jobs, dates, numbers).
  const steps = detailSteps(draft, settled);
  const stepChecks = [...new Set(steps.map((s) => STEP_CHECK[s.kind]))];
  const stepFail = failing(stepChecks);
  if (steps.length > 0 && (checks === null || stepFail.length > 0)) {
    const kinds = new Set(steps.map((s) => s.kind));
    const topics = [
      kinds.has('contact') && 'contact details',
      (kinds.has('job') || kinds.has('dates') || kinds.has('styles')) && 'jobs and dates',
      kinds.has('numbers') && 'numbers for your achievements',
    ].filter(Boolean) as string[];
    options.push({
      id: 'details', kind: 'session', title: 'Add the details only you know',
      description: `${steps.length} short ${steps.length === 1 ? 'question' : 'questions'}: ${topics.join(', ')}.`
        + (kinds.has('numbers') ? ' Adding numbers can use 1 credit; you confirm it first. The rest is free.' : ' All free.'),
      gain: checks ? sum(stepFail) : null, targets: [], checks: stepFail, steps,
    });
  }

  const coveredByMissing = new Set(options.find((o) => o.id === 'missing')?.checks.map((c) => c.id) ?? []);
  const handled = [asksSkills && 'go_skills', asksEducation && 'go_education'].filter(Boolean) as string[];
  // A missing headline has its own option (we write it), so it is not also listed as something only the user knows.
  const headlineOffered = options.some((o) => o.id === 'headline');
  const needs = (checks ?? []).filter(
    (c) =>
      c.fix && NEEDS_KINDS.includes(c.fix_kind ?? '') && !handled.includes(c.fix_kind ?? '') &&
      !(headlineOffered && c.id === 'C4') && !(steps.length > 0 && stepChecks.includes(c.id)) && !coveredByMissing.has(c.id),
  );
  if (needs.length > 0) {
    options.push({
      id: 'needs', kind: 'needs', title: 'More to check in the Advanced editor',
      description: needs.map((c) => c.label).join(', ') + '.',
      gain: sum(needs), targets: [], checks: needs, goTo: SECTION_OF[needs[0].fix_kind ?? ''],
    });
  }

  // A spelling check of everything on the CV: always available, free, last on the menu.
  if (draft.skills.length > 0 || draft.summary.trim() || hasExperience(draft)) {
    options.push({
      id: 'spelling', kind: 'session', title: 'Check spelling',
      description: 'We look for typing mistakes in your skills, titles, summary and descriptions. Free; you choose each fix.',
      gain: null, targets: [], checks: [], steps: [],
    });
  }

  shareOut(options, left);

  // What is missing comes first (the user's choice: empty roles, then skills, then education); then the biggest gain.
  const first = (o: GuideOption) => (o.id === 'missing' ? 0 : o.id === 'spelling' ? 2 : 1);
  return options.sort((a, b) => first(a) - first(b) || (b.gain ?? -1) - (a.gain ?? -1));
}

/**
 * Rounds the "up to +N" of the options together, so that they add up to what the checks could really add and never to more than
 * the points left to 100. Rounded one by one they could add up to one or two more: 10 + 13 + 10 + 3 + 3 = 39 with 38 left
 * (found by the user). Largest remainder: every option gets its whole part, and the last points go to the biggest fractions.
 * Options that cover the same check (the roles' descriptions count the wording checks too) can add up to more than is left on
 * their own, so then each is just rounded: the same points are counted by both, and getting them once is what counts.
 */
export function shareOut(options: GuideOption[], left: number): void {
  const items = options.filter((o) => o.gain !== null);
  const exact = items.map((o) => o.gain as number);
  const total = exact.reduce((a, b) => a + b, 0);
  if (total > left + 0.5) {
    items.forEach((o) => { o.gain = Math.round(o.gain as number); });
    return;
  }
  const whole = exact.map((g) => Math.floor(g));
  let extra = Math.min(Math.round(total), left) - whole.reduce((a, b) => a + b, 0);
  const byFraction = exact.map((_g, i) => i).sort((a, b) => (exact[b] - whole[b]) - (exact[a] - whole[a]));
  for (const i of byFraction) {
    if (extra <= 0) break;
    whole[i] += 1;
    extra -= 1;
  }
  items.forEach((o, i) => { o.gain = whole[i]; });
}
