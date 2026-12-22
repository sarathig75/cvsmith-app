import { AxiosError } from 'axios';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api';

export type MockReply = { status: number; data?: unknown };
export type Handler = (req: { method: string; url: string; data: unknown; headers: InternalAxiosRequestConfig['headers'] }) => MockReply | Promise<MockReply>;

/** Replaces only the HTTP transport of the real axios instance; interceptors and services run for real. */
export function mockHttp(handler: Handler) {
  const calls: { method: string; url: string; data: unknown; auth?: string }[] = [];
  api.defaults.adapter = async (config) => {
    const method = (config.method ?? 'get').toLowerCase();
    const url = config.url ?? '';
    let data: unknown = config.data;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { /* leave as is */ }
    }
    calls.push({ method, url, data, auth: config.headers?.get?.('Authorization') as string | undefined });
    const reply = await handler({ method, url, data, headers: config.headers });
    const response: AxiosResponse = { data: reply.data, status: reply.status, statusText: '', headers: {}, config };
    if (reply.status >= 400) throw new AxiosError('fail', String(reply.status), config, null, response);
    return response;
  };
  return calls;
}

export const apiError = (status: number, code: string, message = 'msg'): MockReply => ({
  status,
  data: { error: { code, message } },
});

/** A user with 20 bought credits, 1 export and 5 alignments (docs/API_CONTRACT.md, "Pricing and payments"). */
export const sampleBalance = {
  suggestion_credits: 20, free_suggestion_left: 1, resets_at: '2026-11-01T00:00:00+00:00',
  export_tokens: 1, alignment_tokens: 5, details_unlocked: true,
};
export const emptyBalance = { ...sampleBalance, suggestion_credits: 0, export_tokens: 0, alignment_tokens: 0, details_unlocked: false };

export const sampleUser = { id: 'u1', email: 'a@b.co', email_verified: false, plan: 'free' as const, created_at: '2026-01-01T00:00:00Z' };
