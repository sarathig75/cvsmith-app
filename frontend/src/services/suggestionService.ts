import { api } from './api';
import type { Suggestion, SuggestionRequest } from '../types';

/** One AI rewrite of one field. Fails with PAYMENT_REQUIRED (402) when the free one and the credits are used up. Nothing is charged until it is accepted. */
export const requestSuggestion = async (body: SuggestionRequest) =>
  // Writing a suggestion takes a few seconds; allow longer than the default timeout.
  (await api.post<Suggestion>('/api/suggestions', body, { timeout: 90000 })).data;

/** Accepting takes the credit (402 PAYMENT_REQUIRED when there is none); declining is free. */
export const decideSuggestion = async (id: string, status: 'accepted' | 'declined') =>
  (await api.patch<Suggestion>(`/api/suggestions/${id}`, { status })).data;

/** Counts the first edit of an accepted suggestion. Metrics only: a failure is ignored by the caller. */
export const markSuggestionEdited = async (id: string) => {
  await api.post(`/api/suggestions/${id}/edited`);
};

export type AtsPreview = {
  score_now: number;
  score_after: number;
  checks_now: { id: string; passed: boolean; points: number }[];
  checks_after: { id: string; passed: boolean; points: number }[];
};

/** What the ATS score would be with these suggested texts in place of the saved ones. Nothing is saved or charged. */
export const previewAtsWith = async (changes: { field: string; entry_id?: string; text: string }[]) =>
  (await api.post<AtsPreview>('/api/ats/preview', { changes })).data;
