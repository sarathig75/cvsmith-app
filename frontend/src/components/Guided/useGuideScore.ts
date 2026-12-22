import { useCallback, useEffect, useRef, useState } from 'react';
import { getAtsScores } from '../../services/dashboardService';
import type { AtsScore } from '../../types';

export const RESCORE_DELAY_MS = 1500;

const startKey = (cvId: string) => `cvsmith-score-start:${cvId}`;
const readStart = (cvId: string | undefined): number | null => {
  try {
    const v = cvId ? sessionStorage.getItem(startKey(cvId)) : null;
    const n = v === null ? NaN : Number(v);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
};
const writeStart = (cvId: string | undefined, score: number | null) => {
  try {
    if (!cvId) return;
    if (score === null) sessionStorage.removeItem(startKey(cvId));
    else sessionStorage.setItem(startKey(cvId), String(score));
  } catch {
    /* no storage: the number lasts while this page is open */
  }
};

/**
 * The one score of the saved CV. `started` is the score when the browser session began (the "before" of "+N since you started"):
 * the first score seen for this CV in this tab, kept in sessionStorage so leaving for the Advanced editor and coming back keeps
 * it; a new tab or a new CV starts again (docs/API_CONTRACT.md, "One stored CV"). The score is worked out
 * again about 1.5 s after each finished save (the CV on screen is saved, then scored), and starts again from nothing when the
 * CV is replaced (`resetKey`), so a number is never left over from the old CV or from before the first save.
 *
 * Working the score out makes a PDF, which can take seconds, so the same saved CV is not scored twice (`savedVersion` says what is
 * saved): the save made just before a score was asked for does not ask again. An answer is shown as soon as it arrives, unless a
 * newer one is already on screen. `pending` is true until the first answer (or failure) for this CV.
 */
export function useGuideScore(
  ready: boolean, flush: () => Promise<unknown>, savedCount = 0, resetKey = 0, cvId?: string, savedVersion?: () => string | null,
) {
  const [score, setScore] = useState<AtsScore | null>(null);
  const [started, setStarted] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [answered, setAnswered] = useState(false);
  const latest = useRef(0); // the last request made
  const shown = useRef(0); // the request whose answer is on screen; answers up to this one are dropped
  const scored = useRef<string | null>(null); // the saved CV the last request was for
  const versionRef = useRef(savedVersion);
  versionRef.current = savedVersion;

  const load = useCallback(async () => {
    const mine = ++latest.current;
    scored.current = versionRef.current?.() ?? null;
    try {
      const pair = await getAtsScores();
      if (mine <= shown.current) return; // a slow answer never replaces a newer one, or belongs to the old CV
      shown.current = mine;
      const after = pair.after;
      setScore(after);
      setFailed(false);
      setAnswered(true);
      if (after) {
        setStarted((s) => {
          if (s !== null) return s;
          const first = readStart(cvId) ?? after.score;
          writeStart(cvId, first);
          return first;
        });
      }
    } catch {
      if (mine !== latest.current || mine <= shown.current) return;
      scored.current = null; // not scored after all: the next save may ask again
      setFailed(true);
    }
  }, [cvId]);

  // The first score is of the SAVED CV, never of what the server can read before the first save: until then it scores the
  // parse with the layout of the uploaded file (a different, often lower, number than the CV in our template, which is the
  // one downloaded). So the page saves first, then scores.
  useEffect(() => {
    if (ready) void flush().then(load, load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, load]);

  // After every finished save (savedCount stays 0 until the first one).
  useEffect(() => {
    if (!ready || savedCount === 0) return;
    const t = setTimeout(() => {
      const version = versionRef.current?.() ?? null;
      if (version === null || version !== scored.current) void load();
    }, RESCORE_DELAY_MS);
    return () => clearTimeout(t);
  }, [savedCount, ready, load]);

  // A new CV: forget the old score and the first score of the visit.
  const lastKey = useRef(resetKey);
  useEffect(() => {
    if (lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    shown.current = latest.current; // an answer still on its way belongs to the old CV
    scored.current = null;
    setAnswered(false);
    setFailed(false);
    writeStart(cvId, null); // a new CV starts a new session for its score
    setScore(null);
    setStarted(null);
  }, [resetKey]);

  /** Saves what is pending, then works the score out again (a rewrite was just applied). */
  const refresh = useCallback(async () => {
    await flush();
    await load();
  }, [flush, load]);

  return { score, started, failed, pending: ready && !answered && !failed, refresh };
}
