import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CanvasPage } from './CanvasPage';
import { emptyBalance, mockHttp, sampleUser } from '../../test/mockHttp';
import { useAuthStore } from '../../store/authStore';
import { emptyDraft } from '../../types/cvDraft';
import type { AtsScore, CV } from '../../types';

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
// What the server sends without credits: no checks, a teaser instead.
const locked: AtsScore = {
  score: 58, framework: 'ats-framework-v2', first_fix: null, checks: [], details_locked: true,
  groups: [
    { key: 'searchability', label: 'Searchability', points: 20, max: 28, percent: 71, issues: 2 },
    { key: 'writing', label: 'Writing', points: 8, max: 18, percent: 44, issues: 4 },
  ],
  teaser: { issues: 6, points: 14, group: 'Writing', fix_points: 4, fix_preview: 'Start 3 of your bullets with a', free_fix: 'dates_format' },
};

function open() {
  useAuthStore.getState().setAuth('t', sampleUser);
  const calls = mockHttp((req) => {
    if (req.url === '/api/billing/balance') return { status: 200, data: emptyBalance };
    if (req.url === '/api/ats') return { status: 200, data: { before: null, after: locked } };
    return { status: 200, data: cv };
  });
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<CanvasPage />} />
        <Route path="/pricing" element={<h1>Pricing page</h1>} />
      </Routes>
    </MemoryRouter>,
  );
  return calls;
}

/** The panel starts closed: one line with the score and the number of issues; one click opens it. */
const openPanel = async () => {
  await userEvent.click(await screen.findByRole('button', { name: /^ATS score/ }, { timeout: 4000 }));
};

describe('ATS score without credits', () => {
  it('starts closed with the score and the issue count on one line, which a user without credits can see', async () => {
    open();
    await screen.findByTestId('ats-after', undefined, { timeout: 4000 }); // the score has loaded
    const line = screen.getByRole('button', { name: /^ATS score/ });
    expect(line).toHaveTextContent('ATS score 58/100');
    expect(line).toHaveTextContent('6 issues to fix');
    expect(screen.queryByTestId('ats-teaser')).not.toBeInTheDocument();
  });

  it('shows the score and the bars, the teaser, and nothing that names a check', async () => {
    const calls = open();
    await openPanel();
    const teaser = await screen.findByTestId('ats-teaser', undefined, { timeout: 4000 });
    expect(within(teaser).getByText(/6 issues found\. Fixing them can add up to/)).toHaveTextContent('+14');
    expect(within(teaser).getByText(/Biggest fix · Writing/)).toBeInTheDocument();
    expect(within(teaser).getByText(/Start 3 of your bullets with a/)).toBeInTheDocument();
    expect(within(teaser).getByText(/The rest of this fix and the other 5 are shown while you have credits/)).toBeInTheDocument();
    expect(within(teaser).getByText(/Credits have no expiry date/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Writing' })).toBeInTheDocument();
    // the counts are plain text: there is no list to open
    expect(screen.queryByRole('button', { name: /issues to fix in/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept .* suggested improvement/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fix all' })).not.toBeInTheDocument();
    // no suggestions are written for a user without credits
    expect(calls.some((c) => c.method === 'post' && c.url === '/api/suggestions')).toBe(false);
  });

  it('links to the prices', async () => {
    open();
    await openPanel();
    const teaser = await screen.findByTestId('ats-teaser', undefined, { timeout: 4000 });
    await userEvent.setup().click(within(teaser).getByRole('link', { name: 'Get 20 credits · Rs. 149 + GST' }));
    expect(await screen.findByRole('heading', { name: 'Pricing page' })).toBeInTheDocument();
  });

  it('keeps the date fix free: it changes the dates and offers Undo', async () => {
    open();
    const user = userEvent.setup();
    await openPanel();
    const teaser = await screen.findByTestId('ats-teaser', undefined, { timeout: 4000 });
    expect(within(teaser).getByText('Free fix')).toBeInTheDocument();
    await user.click(within(teaser).getByRole('button', { name: 'Show years only on every date' }));
    expect(await screen.findByRole('button', { name: /Undo/ })).toBeInTheDocument();
  });
});
