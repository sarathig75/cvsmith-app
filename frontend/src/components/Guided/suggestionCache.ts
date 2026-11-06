import { requestSuggestion } from '../../services/suggestionService';
import type { Suggestion, SuggestionRequest } from '../../types';

/** Suggestions already asked for in this visit, so the first confirm screen is instant when it was written in the background. */
export type SuggestionCache = Map<string, Promise<Suggestion>>;

export function fetchSuggestion(cache: SuggestionCache, request: SuggestionRequest): Promise<Suggestion> {
  const key = JSON.stringify(request);
  const earlier = cache.get(key);
  if (earlier) return earlier;
  const pending = requestSuggestion(request);
  cache.set(key, pending);
  pending.catch(() => cache.delete(key)); // a failure is asked for again, not remembered
  return pending;
}
