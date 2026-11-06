import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useGuideScore } from './useGuideScore';
import { mockHttp } from '../../test/mockHttp';
import type { AtsScore } from '../../types';

const score = (n: number): AtsScore => ({ score: n, framework: 'ats-framework-v3', first_fix: null, checks: [], groups: [] });

function serve(scores: number[]) {
  let i = 0;
  return mockHttp((req) =>
    req.url === '/api/ats'
      ? { status: 200, data: { after: score(scores[Math.min(i++, scores.length - 1)]) } }
      : { status: 200, data: {} },
  );
}

type Props = { ready: boolean; saved: number; key: number };
const run = (initial: Props, flush: () => Promise<unknown> = vi.fn(async () => true)) =>
  renderHook((p: Props) => useGuideScore(p.ready, flush, p.saved, p.key, 'cv1'), { initialProps: initial });

describe('useGuideScore', () => {
  beforeEach(() => sessionStorage.clear());

  it('works the score out once the CV is ready, and again after each finished save', async () => {
    const calls = serve([77, 80]);
    const { result, rerender } = run({ ready: true, saved: 0, key: 0 });
    await waitFor(() => expect(result.current.score?.score).toBe(77));
    expect(result.current.started).toBe(77);
    rerender({ ready: true, saved: 1, key: 0 });
    await waitFor(() => expect(result.current.score?.score).toBe(80), { timeout: 4000 });
    expect(result.current.started).toBe(77); // "+3 since you started" counts from the first number of the visit
    expect(calls.filter((c) => c.url === '/api/ats')).toHaveLength(2);
  });

  it('starts again from nothing when the CV is replaced: no old score, and a new "started"', async () => {
    serve([77, 55]);
    const { result, rerender } = run({ ready: true, saved: 0, key: 0 });
    await waitFor(() => expect(result.current.score?.score).toBe(77));
    rerender({ ready: false, saved: 0, key: 1 }); // the new CV is being read
    await waitFor(() => expect(result.current.score).toBeNull());
    expect(result.current.started).toBeNull();
    rerender({ ready: true, saved: 0, key: 1 });
    await waitFor(() => expect(result.current.score?.score).toBe(55));
    expect(result.current.started).toBe(55); // not 77
  });

  it('saves the CV before the first score, so the first number is the saved CV\'s and not the raw parse\'s', async () => {
    const order: string[] = [];
    mockHttp((req) => {
      if (req.url === '/api/ats') order.push('score');
      return { status: 200, data: { after: score(83) } };
    });
    const flush = async () => {
      await new Promise((r) => setTimeout(r, 50));
      order.push('saved');
      return true;
    };
    const { result } = run({ ready: true, saved: 0, key: 0 }, flush);
    await waitFor(() => expect(result.current.score?.score).toBe(83));
    expect(order.slice(0, 2)).toEqual(['saved', 'score']);
  });

  it('keeps the score the session began with when the page is opened again (leaving for the Advanced editor and back)', async () => {
    serve([77, 90]);
    const first = run({ ready: true, saved: 0, key: 0 });
    await waitFor(() => expect(first.result.current.started).toBe(77));
    first.unmount(); // the page is left
    const again = run({ ready: true, saved: 0, key: 0 });
    await waitFor(() => expect(again.result.current.score?.score).toBe(90));
    expect(again.result.current.started).toBe(77); // "+13 since you started", not 0
  });

  it('a new session (nothing kept for this CV) begins at the current score', async () => {
    serve([90]);
    const { result } = run({ ready: true, saved: 0, key: 0 });
    await waitFor(() => expect(result.current.started).toBe(90));
  });
});
