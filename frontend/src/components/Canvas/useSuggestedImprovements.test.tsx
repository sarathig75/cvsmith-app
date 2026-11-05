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
