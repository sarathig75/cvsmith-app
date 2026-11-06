import { useCallback, useEffect, useRef, useState } from 'react';
import { getAtsScores } from '../../services/dashboardService';
import type { AtsScore } from '../../types';

export const RESCORE_DELAY_MS = 1500;

/**
 * The one score of the saved CV. `started` is the first score of the visit, for "+N since you started". It is worked out
 * again about 1.5 s after each finished save (the CV on screen is saved, then scored), and starts again from nothing when the
 * CV is replaced (`resetKey`), so a number is never left over from the old CV or from before the first save.
 */
export function useGuideScore(ready: boolean, flush: () => Promise<unknown>, savedCount = 0, resetKey = 0) {
  const [score, setScore] = useState<AtsScore | null>(null);
  const [started, setStarted] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const pair = await getAtsScores();
      if (mine !== latest.current) return; // a slow answer never replaces a newer one
      const after = pair.after;
      setScore(after);
      setFailed(false);
      if (after) setStarted((s) => (s === null ? after.score : s));
    } catch {
      if (mine === latest.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  // After every finished save (savedCount stays 0 until the first one).
  useEffect(() => {
    if (!ready || savedCount === 0) return;
    const t = setTimeout(() => void load(), RESCORE_DELAY_MS);
    return () => clearTimeout(t);
  }, [savedCount, ready, load]);

  // A new CV: forget the old score and the first score of the visit.
  const lastKey = useRef(resetKey);
  useEffect(() => {
    if (lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    latest.current += 1; // an answer still on its way belongs to the old CV
    setScore(null);
    setStarted(null);
  }, [resetKey]);

  /** Saves what is pending, then works the score out again (a rewrite was just applied). */
  const refresh = useCallback(async () => {
    await flush();
    await load();
  }, [flush, load]);

  return { score, started, failed, refresh };
}
