import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useGuideScore } from './useGuideScore';
import { mockHttp } from '../../test/mockHttp';
import type { AtsScore } from '../../types';

const score = (n: number): AtsScore => ({ score: n, framework: 'ats-framework-v3', first_fix: null, checks: [], groups: [] });

function serve(scores: number[]) {
  let i = 0;
  return mockHttp((req) =>
    req.url === '/api/ats'
      ? { status: 200, data: { before: null, after: score(scores[Math.min(i++, scores.length - 1)]) } }
      : { status: 200, data: {} },
  );
}

type Props = { ready: boolean; saved: number; key: number };
const run = (initial: Props, flush: () => Promise<unknown> = vi.fn(async () => true)) =>
  renderHook((p: Props) => useGuideScore(p.ready, flush, p.saved, p.key), { initialProps: initial });

describe('useGuideScore', () => {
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
      return { status: 200, data: { before: null, after: score(83) } };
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
});
