import type { AtsCheck, AtsScore, SuggestionRequest } from '../../types';
import type { CvDraft } from '../../types/cvDraft';
import { gain } from '../Common/ScoreGroups';
import { MAX_SUMMARY_WORDS, wordCount } from '../../utils/bulletLengths';

/** One thing the guided Canvas can offer (docs/GUIDED_CANVAS_PLAN.md, section 4). */
export type GuideOption = {
  id: 'jobs' | 'summary' | 'headline' | 'missing';
  title: string;
  description: string;
  /** The most the checks it fixes could add ("up to +N"); null when the details of the score are not available. */
  gain: number | null;
  /** 'rewrite': we write it and the user confirms. 'needs': only the user knows (stage 5 asks questions; for now the Advanced editor). */
  kind: 'rewrite' | 'needs';
  /** For a rewrite: the texts to rewrite, one confirm screen each. */
  targets: Target[];
  /** For 'needs': the failing checks and the Canvas section to open for the first. */
  checks: AtsCheck[];
  goTo?: string;
};

export type Target = { label: string; request: SuggestionRequest };

const WORDING = ['A6', 'A8', 'A9', 'A10'];
const NEEDS_KINDS = ['go_contact', 'go_skills', 'go_education', 'go_experience', 'go_sections', 'dates_format'];
const SECTION_OF: Record<string, string> = {
  go_contact: 'personal', go_skills: 'skills', go_education: 'education',
  go_experience: 'experience', go_sections: 'experience', dates_format: 'experience',
};

/** The job and project descriptions, in the order they are rewritten. */
export function descriptionTargets(draft: CvDraft): Target[] {
  const targets: Target[] = [];
  for (const e of draft.experience) {
    if (!e.description?.trim()) continue;
    const who = [e.title, e.company].filter(Boolean).join(' at ');
    targets.push({
      label: who || 'A job',
      request: { field: 'experience', entry_id: e.id, text: e.description, context: { title: e.title ?? '', company: e.company ?? '' } },
    });
  }
  for (const e of draft.projects) {
    if (!e.description?.trim()) continue;
    targets.push({
      label: e.name ? `Project: ${e.name}` : 'A project',
      request: { field: 'projects', entry_id: e.id, text: e.description, context: { title: e.name ?? '' } },
    });
  }
  return targets;
}

const sum = (checks: AtsCheck[]) => checks.reduce((n, c) => n + gain(c), 0);
const hasExperience = (d: CvDraft) => d.experience.some((e) => e.title || e.company || e.description?.trim());

/**
 * The options for what to improve, biggest first. They come from the CV itself and, when the score has its details (the
 * user has credits), from the failing checks, which also give the points each could add.
 */
export function guideOptions(score: AtsScore | null, draft: CvDraft): GuideOption[] {
  const checks = score && !score.details_locked && Array.isArray(score.checks) ? score.checks : null;
  const failing = (ids: string[]) => (checks ?? []).filter((c) => ids.includes(c.id) && c.fix);
  const options: GuideOption[] = [];

  const jobs = descriptionTargets(draft);
  const wording = failing(WORDING);
  if (jobs.length > 0 && (checks === null || wording.length > 0)) {
    options.push({
      id: 'jobs', kind: 'rewrite', title: 'Rewrite your job descriptions',
      description: `${jobs.length} ${jobs.length === 1 ? 'description' : 'descriptions'}: bullets of the right length, varied opening verbs, no filler.`,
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

  const needs = (checks ?? []).filter((c) => c.fix && NEEDS_KINDS.includes(c.fix_kind ?? ''));
  if (needs.length > 0) {
    options.push({
      id: 'missing', kind: 'needs', title: 'Add what is missing',
      description: needs.map((c) => c.label).join(', ') + '.',
      gain: sum(needs), targets: [], checks: needs, goTo: SECTION_OF[needs[0].fix_kind ?? ''],
    });
  }

  return options.sort((a, b) => (b.gain ?? -1) - (a.gain ?? -1));
}
