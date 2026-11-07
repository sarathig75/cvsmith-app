import { api } from './api';

export type SpellItem = { id: string; text: string };
export type SpellIssue = { id: string; wrong: string; right: string };

/**
 * Likely typos in the given texts, each with the right spelling (free; nothing is stored). A failure gives no issues: a spelling
 * check never stops a save. Up to 40 items per request; longer lists are sent in batches.
 */
export async function checkSpelling(items: SpellItem[]): Promise<SpellIssue[]> {
  const filled = items.filter((i) => i.text.trim());
  const issues: SpellIssue[] = [];
  for (let at = 0; at < filled.length; at += 40) {
    try {
      const { data } = await api.post<{ issues: SpellIssue[] }>('/api/spelling/check', { items: filled.slice(at, at + 40) }, { timeout: 20000 });
      issues.push(...data.issues);
    } catch {
      /* the check is a help, not a gate */
    }
  }
  return issues;
}

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text with the whole word `wrong` replaced by `right` (every occurrence in that text). */
export const fixWord = (text: string, wrong: string, right: string) =>
  text.replace(new RegExp(`(?<![A-Za-z])${escape(wrong)}(?![A-Za-z])`, 'g'), right);
