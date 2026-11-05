import '@testing-library/jest-dom/vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useSuggestedImprovements } from './useSuggestedImprovements';
import { mockHttp } from '../../test/mockHttp';
import { emptyDraft } from '../../types/cvDraft';

const draft = () => {
  const d = emptyDraft('a@b.c');
  d.experience = [{ id: 'e1', title: 'Lead', company: 'Acme', description: '• Led it' }] as never;
  return d;
};
const reply = (text: string) => ({
  status: 201,
  data: { id: 's1', field: 'experience', original: '• Led it', suggested: text, changed: true, status: 'pending' },
});

describe('suggested improvements', () => {
  it('forgets what was found and applied when the CV is replaced, and looks again', async () => {
    const calls = mockHttp((req) => (req.url.includes('/ats/preview')
      ? { status: 200, data: { score_now: 60, score_after: 70, checks_now: [{ id: 'A9', passed: false, points: 0 }], checks_after: [{ id: 'A9', passed: true, points: 5 }] } }
      : req.url.includes('/decide') || req.method === 'put' ? { status: 200, data: {} } : reply('• Led it well')));
    const apply = vi.fn();
    const props = { draft: draft(), enabled: true, apply, restore: vi.fn(), onUsed: vi.fn() };
    const { result, rerender } = renderHook((p: typeof props & { resetKey: number }) => useSuggestedImprovements(p), {
      initialProps: { ...props, resetKey: 0 },
    });
    await waitFor(() => expect(result.current.phase).toBe('done'));
    expect(result.current.count).toBe(1);
    expect(result.current.predicted).toEqual({ improved: ['A9'], passing: ['A9'], gain: 10, delta: { A9: 5 } });
    await act(async () => result.current.accept());
    await waitFor(() => expect(result.current.phase).toBe('applied'));
    expect(result.current.applied).toBe(1);
    const asked = calls.filter((c) => c.url.includes('/suggestions') && c.method === 'post').length;

    rerender({ ...props, resetKey: 1 });
    await waitFor(() => expect(result.current.phase).toBe('done')); // looked again for the new CV
    expect(result.current.applied).toBe(0);
    expect(calls.filter((c) => c.url.includes('/suggestions') && c.method === 'post').length).toBeGreaterThan(asked);
  });
});

describe('the points shown for the suggestions', () => {
  it('add up to the points the score really goes up by (no rounding up of each check)', async () => {
    const d = emptyDraft('a@b.c');
    d.experience = [{ id: 'e1', title: 'T', company: 'C', description: '• Led it' }] as never;
    mockHttp((req) => {
      if (req.url.includes('/ats/preview')) {
        // 5.5 + 4 = 9.5 points of checks: the score, rounded once, goes from 80 to 89
        const now = [{ id: 'A6', passed: false, points: 0 }, { id: 'A8', passed: false, points: 0 }];
        const after = [{ id: 'A6', passed: true, points: 5.5 }, { id: 'A8', passed: true, points: 4 }];
        return { status: 200, data: { score_now: 80, score_after: 89, checks_now: now, checks_after: after } };
      }
      return reply('• Led it well');
    });
    const { result } = renderHook(() =>
      useSuggestedImprovements({ draft: d, enabled: true, apply: vi.fn(), restore: vi.fn(), onUsed: vi.fn() }),
    );
    await waitFor(() => expect(result.current.phase).toBe('done'));
    const p = result.current.predicted!;
    expect(p.gain).toBe(9);
    expect(p.delta.A6 + p.delta.A8).toBe(9); // not 6 + 4 = 10
  });
});

describe('looking for improvements', () => {
  it('asks for every description and keeps them in the order of the CV', async () => {
    const d = emptyDraft('a@b.c');
    d.experience = ['e1', 'e2', 'e3', 'e4'].map((id) => ({ id, title: 'T', company: 'C', description: `• Led ${id}` })) as never;
    mockHttp((req) => {
      if (req.url.includes('/ats/preview')) return { status: 200, data: { score_now: 1, score_after: 1, checks_now: [], checks_after: [] } };
      const body = req.data as { entry_id: string; text: string };
      return { status: 201, data: { id: `s-${body.entry_id}`, field: 'experience', entry_id: body.entry_id, original: body.text, suggested: `${body.text} well`, changed: true, status: 'pending' } };
    });
    const apply = vi.fn();
    const { result } = renderHook(() =>
      useSuggestedImprovements({ draft: d, enabled: true, apply, restore: vi.fn(), onUsed: vi.fn() }),
    );
    await waitFor(() => expect(result.current.phase).toBe('done'));
    expect(result.current.count).toBe(4);
    await act(async () => result.current.accept());
    await waitFor(() => expect(result.current.phase).toBe('applied'));
    expect(apply.mock.calls.map((c) => c[0].entry_id)).toEqual(['e1', 'e2', 'e3', 'e4']);
  });
});
