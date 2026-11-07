import { api } from './api';

export type SpellItem = { id: string; text: string };
export type SpellIssue = { id: string; wrong: string; right: string };

const KEPT = 'cvsmith-guide-kept';
const kept = (): string[] => {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEPT) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
/** The user chose "Keep as typed" for this word (a name, a tool): it is not asked about again in this browser session. */
export const keepWord = (word: string): void => {
  try {
    sessionStorage.setItem(KEPT, JSON.stringify([...new Set([...kept(), word.toLowerCase()])]));
  } catch {
    /* no storage: asked again */
  }
};

/**
 * Likely typos in the given texts, each with the right spelling (free; nothing is stored). A failure gives no issues: a spelling
 * check never stops a save. Up to 40 items per request; longer lists are sent in batches.
 */
export async function checkSpellingResult(items: SpellItem[]): Promise<{ issues: SpellIssue[]; failed: boolean }> {
  const filled = items.filter((i) => i.text.trim());
  const issues: SpellIssue[] = [];
  let failed = false;
  for (let at = 0; at < filled.length; at += 40) {
    try {
      const { data } = await api.post<{ issues: SpellIssue[] }>('/api/spelling/check', { items: filled.slice(at, at + 40) }, { timeout: 20000 });
      issues.push(...data.issues);
    } catch {
      failed = true; // the check is a help, not a gate: a save goes on; the "Check spelling" screen says it could not check
    }
  }
  const keptWords = kept();
  return { issues: issues.filter((i) => !keptWords.includes(i.wrong.toLowerCase())), failed };
}

export async function checkSpelling(items: SpellItem[]): Promise<SpellIssue[]> {
  return (await checkSpellingResult(items)).issues;
}

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text with the whole word `wrong` replaced by `right` (every occurrence in that text). */
export const fixWord = (text: string, wrong: string, right: string) =>
  text.replace(new RegExp(`(?<![A-Za-z])${escape(wrong)}(?![A-Za-z])`, 'g'), right);
