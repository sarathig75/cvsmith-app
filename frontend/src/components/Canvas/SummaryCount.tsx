import { MAX_SUMMARY_WORDS, wordCount } from '../../utils/bulletLengths';

/**
 * Under the professional summary: how many words it has. A summary is 100 words or fewer (the "Summary is concise" check);
 * over that it says so. It only warns: the text is never cut or blocked.
 */
export function SummaryCount({ id, text }: { id: string; text: string }) {
  const n = wordCount(text);
  if (n === 0) return null;
  const over = n > MAX_SUMMARY_WORDS;
  return (
    <p id={id} aria-live="polite" className={`mt-1 text-xs ${over ? 'text-warning-text' : 'text-slate-500'}`}>
      {n} of {MAX_SUMMARY_WORDS} words
      {over && ` · ${n - MAX_SUMMARY_WORDS} over: shorten it, or press the lightbulb and we will write a shorter one`}
    </p>
  );
}
