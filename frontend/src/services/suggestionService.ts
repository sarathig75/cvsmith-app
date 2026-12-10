import { api } from './api';
import type { Suggestion, SuggestionRequest } from '../types';

/** One AI rewrite of one field. Fails with PAYMENT_REQUIRED (402) when the free one and the credits are used up. Nothing is charged until it is accepted. */
export const requestSuggestion = async (body: SuggestionRequest) =>
  // Writing a suggestion takes a few seconds; allow longer than the default timeout.
  (await api.post<Suggestion>('/api/suggestions', body, { timeout: 90000 })).data;

export type Answers = { did: string; tools: string; numbers: string };

/** A job or project description written from the user's answers. Same rules as a suggestion: nothing is charged until it is accepted; `missing_details` lists names and numbers the answers do not contain (an alert, not a refusal). */
export const requestFromAnswers = async (request: SuggestionRequest, answers: Answers) =>
  (
    await api.post<Suggestion>(
      '/api/suggestions/from-answers',
      { field: request.field, entry_id: request.entry_id ?? null, context: request.context ?? {}, ...answers },
      { timeout: 90000 },
    )
  ).data;

export type Fact = { bullet: number; text: string };

/** The user's own numbers put into named bullets of a description (bullet counted from 1). Same money rules as a suggestion; `missing_details` lists names and numbers that neither the text, the facts nor the CV contain (an alert, not a refusal). */
export const requestAddFacts = async (request: SuggestionRequest, facts: Fact[]) =>
  (
    await api.post<Suggestion>(
      '/api/suggestions/add-facts',
      { field: request.field, entry_id: request.entry_id ?? null, text: request.text, context: request.context ?? {}, facts },
      { timeout: 90000 },
    )
  ).data;

/** Accepting takes the credit (402 PAYMENT_REQUIRED when there is none); declining is free. */
export const decideSuggestion = async (id: string, status: 'accepted' | 'declined') =>
  (await api.patch<Suggestion>(`/api/suggestions/${id}`, { status })).data;

/** Counts the first edit of an accepted suggestion. Metrics only: a failure is ignored by the caller. */
export const markSuggestionEdited = async (id: string) => {
  await api.post(`/api/suggestions/${id}/edited`);
};

/** A bullet that holds back a wording check, with why in plain words (free, no AI; needs credits, like the details of the score). */
export type WeakBullet = { field: 'experience' | 'projects'; entry_id: string | null; text: string; kinds: string[]; reasons: string[] };

export const fetchWeakBullets = async (): Promise<WeakBullet[]> => (await api.get<WeakBullet[]>('/api/suggestions/weak-bullets')).data;

export type AtsPreview = {
  score_now: number;
  score_after: number;
  checks_now: { id: string; passed: boolean; points: number }[];
  checks_after: { id: string; passed: boolean; points: number }[];
};

/** What the ATS score would be with these suggested texts in place of the saved ones. Nothing is saved or charged. */
export const previewAtsWith = async (changes: { field: string; entry_id?: string; text: string }[]) =>
  (await api.post<AtsPreview>('/api/ats/preview', { changes })).data;

export type GuideEvent =
  | 'guide_option_chosen' | 'guide_correction_applied' | 'guide_correction_skipped'
  | 'detail_fixed' | 'advanced_editor_opened' | 'summary_shortened';

/** A funnel step of the guided Canvas (docs/FUNNEL.md). Option name and source only, never CV text; a failure is ignored. */
export const recordGuideEvent = (event: GuideEvent, option?: string, source?: 'ai' | 'answers' | 'facts' | 'free') => {
  api.post('/api/events', { event, option, source }).catch(() => undefined);
};
