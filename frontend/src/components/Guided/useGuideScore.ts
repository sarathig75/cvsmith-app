import { useCallback, useEffect, useRef, useState } from 'react';
import { getAtsScores } from '../../services/dashboardService';
import type { AtsScore } from '../../types';

/** The one score of the saved CV. `started` is the first score of the visit, for "+N since you started". */
export function useGuideScore(ready: boolean, flush: () => Promise<unknown>) {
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

  /** Saves what is pending, then works the score out again (a rewrite was just applied). */
  const refresh = useCallback(async () => {
    await flush();
    await load();
  }, [flush, load]);

  return { score, started, failed, refresh };
}
