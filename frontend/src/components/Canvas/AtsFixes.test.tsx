import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CanvasPage } from './CanvasPage';
import { mockHttp, sampleBalance, sampleUser } from '../../test/mockHttp';
import { useAuthStore } from '../../store/authStore';
import { emptyDraft } from '../../types/cvDraft';
import type { AtsCheck, AtsScore, CV } from '../../types';

const draft = {
  ...emptyDraft('a@b.co'),
  personal: { ...emptyDraft().personal, name: 'Jane Doe', headline: 'Analyst' },
  experience: [
    { id: 'e1', title: 'Analyst', company: 'Acme', start: '2019-03', end: '2021-06', description: '• Did reports' },
    { id: 'e2', title: 'Intern', company: 'Beta', start: '2018', end: '2019', yearOnly: 'true', description: '• Did filing' },
  ],
};
const cv: CV = {
  id: 'cv1', title: 'My CV', privacy: 'public', parsing_status: 'not_uploaded', parsing_error: null,
  parsing_parts: { basics: 'complete', experience: 'complete', extras: 'complete' }, json_resume: {},
  content: draft, applied_parts: [], content_updated_at: null, created_at: '2026-01-01T00:00:00Z',
};

const fail = (over: Partial<AtsCheck>): AtsCheck => ({
  id: 'A3', label: 'Contact details complete', passed: false, points: 7, max: 11, fix: 'Add your phone.',
  group: 'searchability', fix_kind: 'go_contact', ...over,
});
const ats: AtsScore = {
  score: 60,
  framework: 'ats-framework-v2',
  first_fix: null,
  checks: [
    fail({}),
    fail({ id: 'A5', label: 'Consistent dates', fix: 'Use one date format throughout.', fix_kind: 'dates_format' }),
    fail({ id: 'A7', label: 'Achievements have numbers', fix: 'Add numbers.', group: 'writing', fix_kind: 'go_experience' }),
    fail({ id: 'A6', label: 'Bullets start with a strong verb', fix: 'Use action verbs.', group: 'writing', fix_kind: 'improve_wording' }),
  ],
  groups: [
    { key: 'searchability', label: 'Searchability', points: 20, max: 32, percent: 62, issues: 2 },
    { key: 'writing', label: 'Writing', points: 10, max: 20, percent: 50, issues: 2 },
  ],
};

function open(score: AtsScore = ats) {
  useAuthStore.getState().setAuth('t', sampleUser);
  const calls = mockHttp((req) => {
    if (req.url === '/api/billing/balance') return { status: 200, data: sampleBalance };
    if (req.url === '/api/ats') return { status: 200, data: { before: null, after: score } };
    if (req.method === 'post' && req.url === '/api/suggestions') {
      const body = req.data as { field: string; entry_id: string; text: string };
      return {
        status: 201,
        data: { id: `s-${body.entry_id}`, field: body.field, entry_id: body.entry_id, original: body.text, suggested: `${body.text} (better)`, changed: true, status: 'pending', created_at: '' },
      };
    }
    if (req.method === 'post' && req.url === '/api/ats/preview') {
      // the suggestions would improve every wording check
      const mk = (pts: number, passed: boolean) => ['A6', 'A8', 'A9', 'A10'].map((id) => ({ id, passed, points: pts }));
      return { status: 200, data: { score_now: 50, score_after: 70, checks_now: mk(0, false), checks_after: mk(5, true) } };
    }
    if (req.method === 'patch' && req.url.startsWith('/api/suggestions/')) return { status: 200, data: {} };
    return { status: 200, data: cv };
  });
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<CanvasPage />} />
      </Routes>
    </MemoryRouter>,
  );
  return calls;
}

/** The panel starts closed: one click on its line opens it. */
const openPanel = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(await screen.findByRole('button', { name: /^ATS score/ }, { timeout: 4000 }));

const saved = (calls: { method: string; data: unknown }[]) =>
  calls.filter((c) => c.method === 'patch').map((c) => c.data as { content: { experience: { start: string; end: string; yearOnly: string }[] } });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('Fixes offered by the ATS score panel', () => {
  // (every test waits for the score line before opening the panel)

  it('"Fix all" shows every date as the year only, saves it, and can be undone', async () => {
    const calls = open();
    const user = userEvent.setup();
    await openPanel(user);
    await user.click(await screen.findByRole('button', { name: 'Fix all' }, { timeout: 4000 }));
    expect(await screen.findByText(/Every date now shows the year only\./)).toBeInTheDocument();
    await vi.waitFor(() => expect(saved(calls).at(-1)?.content.experience[0]).toMatchObject({ start: '2019', end: '2021', yearOnly: 'true' }), {
      timeout: 4000,
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await vi.waitFor(() => expect(saved(calls).at(-1)?.content.experience[0]).toMatchObject({ start: '2019-03', end: '2021-06' }), {
      timeout: 4000,
    });
    expect(screen.queryByText(/Every date now shows the year only/)).not.toBeInTheDocument();
  }, 15000);

  it('the date issue has its own button that does the same', async () => {
    const calls = open();
    const user = userEvent.setup();
    await openPanel(user);
    await user.click(screen.getByRole('button', { name: 'Show years only on every date' }));
    await vi.waitFor(() => expect(saved(calls).at(-1)?.content.experience[0].start).toBe('2019'), { timeout: 4000 });
  });

  it('a contact issue jumps to the contact details and focuses the first empty field', async () => {
    open();
    const user = userEvent.setup();
    await openPanel(user);
    await user.click(screen.getByRole('button', { name: 'Go to contact details' }));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(document.activeElement).toHaveValue('');
    expect(document.activeElement?.closest('section')).toHaveAttribute('data-preview-target', 'personal');
  });

  it('the completeness and summary checks jump to the summary, skills and education sections', async () => {
    const complete: AtsScore = {
      ...ats,
      framework: 'ats-framework-v3',
      checks: [
        fail({ id: 'C1', label: 'Professional summary present', fix: 'Write a short professional summary.', group: 'completeness', fix_kind: 'go_summary' }),
        fail({ id: 'C2', label: 'At least 5 skills', fix: 'Add 3 more skills (at least 5).', group: 'completeness', fix_kind: 'go_skills' }),
        fail({ id: 'C3', label: 'Education present', fix: 'Add your education.', group: 'completeness', fix_kind: 'go_education' }),
      ],
      groups: [{ key: 'completeness', label: 'Completeness', points: 6, max: 21, percent: 29, issues: 3 }],
    };
    open(complete);
    const user = userEvent.setup();
    await openPanel(user);
    for (const [name, target] of [['Go to summary', 'summary'], ['Go to skills', 'skills'], ['Go to education', 'education']]) {
      await user.click(screen.getByRole('button', { name }));
      expect(document.activeElement?.closest(`[data-preview-target="${target}"]`)).not.toBeNull();
    }
  });

  it('numbers can only come from the user: the button jumps to work experience, nothing is changed', async () => {
    const calls = open();
    const user = userEvent.setup();
    await openPanel(user);
    await user.click(screen.getByRole('button', { name: 'Go to work experience' }));
    expect(document.activeElement?.closest('[data-preview-target="experience"]')).not.toBeNull();
    expect(saved(calls)).toHaveLength(0);
  });

  it('the wording issue offers the suggestions already written; accepting one per job takes a credit each', async () => {
    const calls = open();
    const user = userEvent.setup();
    await openPanel(user);
    const accept = await screen.findByRole('button', { name: 'Accept 2 suggested improvements' }, { timeout: 4000 });
    // written when the panel opened, nothing charged yet
    expect(calls.filter((c) => c.method === 'post' && c.url === '/api/suggestions')).toHaveLength(2);
    expect(calls.filter((c) => c.method === 'patch' && c.url.startsWith('/api/suggestions/'))).toHaveLength(0);
    await user.click(accept);
    expect(await screen.findByText(/2 improvements applied/)).toBeInTheDocument();
    const decisions = calls.filter((c) => c.method === 'patch' && c.url.startsWith('/api/suggestions/'));
    expect(decisions.map((c) => (c.data as { status: string }).status)).toEqual(['accepted', 'accepted']);
    expect(screen.getByRole('button', { name: /Undo/ })).toBeInTheDocument();
  });
});
