import { api } from './api';
import type { Balance } from '../types';

export const getBalance = async () => (await api.get<Balance>('/api/billing/balance')).data;

/** Suggestions the user can still accept: this month's free one plus the bought credits. */
export const suggestionsLeft = (b: Balance | null) => (b ? b.free_suggestion_left + b.suggestion_credits : undefined);
