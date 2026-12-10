/**
 * What the guide has already dealt with in this browser session, per CV, so a second pass asks only about the rest. Without it,
 * "Rewrite your job descriptions" offered all 7 again after 4 were applied and 3 skipped. Keys say what was settled:
 *   rewrite:<entry id>  a description that was rewritten, or that the writer found fine (value: hash of its text)
 *   nb:<hash of bullet> a bullet the user left without a number, or that numbers could not be added to ("1")
 *   wb:<hash of bullet> a bullet of a job description that could not be improved (the suggestion did not fix why it was listed)
 * Texts are kept as hashes, so a description the user edits afterwards is asked about again.
 */
export type Settled = Record<string, string>;

const KEY = 'cvsmith-guide-rewritten:';

export const hashText = (text: string | undefined): string => {
  const t = (text ?? '').trim();
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return `${t.length}:${h}`;
};

export const rewriteKey = (entryId: string) => `rewrite:${entryId}`;
export const weakKey = (bullet: string) => `wb:${hashText(bullet)}`;
export const bulletKey = (bullet: string) => `nb:${hashText(bullet)}`;

export const loadSettled = (cvId: string): Settled => {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY + cvId) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Settled) : {};
  } catch {
    return {};
  }
};

export const saveSettled = (cvId: string, settled: Settled): void => {
  try {
    sessionStorage.setItem(KEY + cvId, JSON.stringify(settled));
  } catch {
    /* no storage: kept while this page is open */
  }
};
