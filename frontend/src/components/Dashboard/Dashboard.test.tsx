import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DashboardPage } from './DashboardPage';
import { NextPage } from './NextPage';
import { apiError, mockHttp, sampleUser } from '../../test/mockHttp';
import type { Handler } from '../../test/mockHttp';
import { useAuthStore } from '../../store/authStore';
import type { Dashboard } from '../../types';

/** Stands in for the Canvas: shows where the user was sent. */
function CanvasProbe() {
  const loc = useLocation();
  return <h1>Canvas page {loc.search}</h1>;
}

const ready: Dashboard = {
  state: 'ready',
  plan: 'free',
  ats: {
    score: 78,
    framework: 'ats-framework-v3',
    checks: [{ id: 'A3', label: 'Contact details complete', passed: false, points: 7, max: 11, fix: 'Add your phone.' }],
    first_fix: { check_id: 'A3', text: 'Add your phone.', points: 4 },
  },
};

function setup(handler: Handler, path = '/dashboard') {
  const calls = mockHttp(handler);
  useAuthStore.getState().setAuth('t', sampleUser);
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/next" element={<NextPage />} />
        <Route path="/canvas" element={<CanvasProbe />} />
        <Route path="/align" element={<h1>Align page</h1>} />
        <Route path="/pricing" element={<h1>Pricing page</h1>} />
      </Routes>
    </MemoryRouter>,
  );
  return calls;
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});

describe('dashboard', () => {
  it('shows one score, with a way back into the guided Canvas, and no CV strength', async () => {
    setup(() => ({ status: 200, data: ready }));
    expect(await screen.findByRole('img', { name: 'Your CV score 78 out of 100' })).toBeInTheDocument();
    expect(screen.queryByText(/CV strength/i)).not.toBeInTheDocument();
    expect(screen.queryByText('ATS format score')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue improving' })).toHaveAttribute('href', '/canvas');
    expect(screen.queryByRole('link', { name: 'Update CV' })).not.toBeInTheDocument();
    expect(screen.queryByText(/compliant|compliance/i)).not.toBeInTheDocument();
  });

  it('puts the score on its own row and New CV, Download and Align to a job together on the next', async () => {
    setup(() => ({ status: 200, data: ready }));
    const score = await screen.findByRole('region', { name: 'Your CV score' });
    const row = screen.getByRole('button', { name: 'Upload new CV' }).closest('.grid');
    expect(row).toHaveClass('md:grid-cols-3');
    expect(row).not.toContainElement(score);
    expect(within(row as HTMLElement).getByText('Start from scratch with a new CV.')).toBeInTheDocument();
    expect(within(row as HTMLElement).getByRole('button', { name: /^Download PDF/ })).toBeInTheDocument();
    expect(within(row as HTMLElement).getByRole('link', { name: 'Align to a job' })).toHaveAttribute('href', '/align');
  });

  it('lets the user upload a new CV from the dashboard, after the replace warning, then opens the Canvas', async () => {
    const calls = setup((req) =>
      req.method === 'post' && req.url === '/api/cv/upload' ? { status: 201, data: {} } : { status: 200, data: ready },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Upload new CV' }));
    expect(screen.getByText('What should happen to your current CV?')).toBeInTheDocument();
    await user.upload(
      screen.getByTestId('replace-cv-input'),
      new File(['%PDF-1.4'], 'new.pdf', { type: 'application/pdf' }),
    );
    await user.click(screen.getByRole('button', { name: 'Upload and replace' }));
    expect(await screen.findByRole('heading', { name: 'Canvas page' })).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'post' && c.url === '/api/cv/upload')).toBe(true);
  });

  it('lists what to fix under each bar when the user has credits, with the details', async () => {
    setup(() => ({
      status: 200,
      data: {
        ...ready,
        ats: {
          score: 72, framework: 'ats-framework-v3',
          groups: [
            { key: 'searchability', label: 'Searchability', points: 24, max: 28, percent: 86, issues: 1 },
            { key: 'writing', label: 'Writing', points: 10, max: 20, percent: 49, issues: 2 },
          ],
          checks: [
            { id: 'A3', label: 'Contact details complete', passed: false, points: 7, max: 11, fix: 'Add your phone.', group: 'searchability' },
            { id: 'A7', label: 'Achievements have numbers', passed: false, points: 0, max: 10, fix: 'Add numbers (results, team size, percentages) to more bullets.', group: 'writing' },
            { id: 'A8', label: 'No filler or passive phrases', passed: false, points: 3, max: 7, fix: 'Replace "responsible for" with what you did.', group: 'writing' },
            { id: 'A1', label: 'Text can be read in order', passed: true, points: 5, max: 5, fix: null, group: 'searchability' },
          ],
          first_fix: { check_id: 'A7', text: 'Add numbers.', points: 10 },
        },
      },
    }));
    const searchability = await screen.findByRole('list', { name: 'Searchability issues' });
    expect(within(searchability).getByText('Contact details complete')).toBeInTheDocument();
    expect(within(searchability).getByText('Add your phone.')).toBeInTheDocument();
    const writing = screen.getByRole('list', { name: 'Writing issues' });
    expect(within(writing).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByText('Text can be read in order')).not.toBeInTheDocument(); // passing checks are not listed
    expect(screen.queryByRole('button', { name: /^Go to/ })).not.toBeInTheDocument(); // the guided Canvas decides what is next
  });

  it('lists the points as score points: the check points scaled by what is available, so they add up to what is left', async () => {
    setup(() => ({
      status: 200,
      data: {
        ...ready,
        ats: {
          score: 77, framework: 'ats-framework-v3', first_fix: null,
          groups: [{ key: 'writing', label: 'Writing', points: 100, max: 130, percent: 77, issues: 2 }],
          checks: [
            { id: 'A7', label: 'Achievements have numbers', passed: false, points: 0, max: 13, fix: 'Add numbers.', group: 'writing' },
            { id: 'A6', label: 'Bullets start with a strong verb', passed: false, points: 0, max: 13, fix: 'Start with verbs.', group: 'writing' },
            { id: 'A1', label: 'Rest', passed: true, points: 104, max: 104, fix: null, group: 'writing' },
          ],
        },
      },
    }));
    const writing = await screen.findByRole('list', { name: 'Writing issues' });
    expect(within(writing).getAllByText('+10')).toHaveLength(2); // 13 of 130 available is 10 on the score, not 13
    expect(within(writing).queryByText('+13')).not.toBeInTheDocument();
  });

  it('without credits names the issues and the points, locks the details, and never says every check passes', async () => {
    setup(() => ({
      status: 200,
      data: {
        ...ready,
        ats: {
          score: 62, framework: 'ats-framework-v3', checks: [], first_fix: null, details_locked: true,
          groups: [
            { key: 'searchability', label: 'Searchability', points: 20, max: 21, percent: 97, issues: 1 },
            { key: 'writing', label: 'Writing', points: 0, max: 38, percent: 0, issues: 5 },
          ],
          teaser: { issues: 6, points: 38, items: [{ label: 'Bullets start with a strong verb', group: 'Writing' }, { label: 'Achievements have numbers', group: 'Writing' }] },
        },
      },
    }));
    expect(await screen.findByText(/6 issues found · up to \+38 points/)).toBeInTheDocument();
    expect(screen.getByText('Bullets start with a strong verb')).toBeInTheDocument();
    expect(screen.getAllByText('The exact details and the fix: with a credit')).toHaveLength(2);
    expect(screen.queryByText('Every check passes.')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue improving' })).toBeInTheDocument();
    expect(screen.getByTestId('pct-writing')).toHaveTextContent('0%'); // a group at 0% still shows its percentage
  });

  it('shows the error and stays on the dashboard when the new CV cannot be uploaded', async () => {
    setup((req) =>
      req.method === 'post' && req.url === '/api/cv/upload'
        ? apiError(415, 'UNSUPPORTED_FILE_TYPE', 'Only PDF and DOCX files are supported.')
        : { status: 200, data: ready },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Upload new CV' }));
    await user.upload(
      screen.getByTestId('replace-cv-input'),
      new File(['%PDF-1.4'], 'new.pdf', { type: 'application/pdf' }),
    );
    await user.click(screen.getByRole('button', { name: 'Upload and replace' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Only PDF and DOCX files are supported.');
    expect(screen.getByRole('img', { name: 'Your CV score 78 out of 100' })).toBeInTheDocument();
  });

  it('shows the upload prompt, not a 0% score, when there is no CV', async () => {
    setup(() => ({ status: 200, data: { state: 'no_cv', plan: 'free', ats: null } }));
    expect(await screen.findByRole('heading', { name: 'Start with your CV' })).toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
    expect(screen.queryByText('ATS format score')).not.toBeInTheDocument();
  });

  it('says so while the CV is being read and when it could not be read', async () => {
    setup(() => ({ status: 200, data: { state: 'parsing', plan: 'free', ats: null } }));
    expect(await screen.findByText(/We are reading your CV/)).toBeInTheDocument();
  });

  it('offers manual entry when the CV could not be read', async () => {
    setup(() => ({ status: 200, data: { state: 'needs_details', plan: 'free', ats: null } }));
    expect(await screen.findByText(/couldn't read your CV automatically/)).toBeInTheDocument();
  });

  it('does not invent a score when the server could not work one out', async () => {
    setup(() => ({ status: 200, data: { ...ready, ats: null } }));
    expect(await screen.findByText(/couldn't work out your score/)).toBeInTheDocument();
  });

  it('downloads the PDF and then lands on "what next"', async () => {
    const calls = setup((req) =>
      req.url === '/api/cv/download' ? { status: 200, data: new Blob(['%PDF']) } : { status: req.url === '/api/next/viewed' ? 204 : 200, data: ready },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^Download PDF/ }));
    expect(await screen.findByRole('heading', { name: /Your CV is downloaded/ })).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/cv/download')).toBe(true);
    expect(calls.some((c) => c.method === 'post' && c.url === '/api/next/viewed')).toBe(true);
  });

  it('offers a purchase when the user has no export left', async () => {
    setup((req) => (req.url === '/api/cv/export' ? apiError(402, 'PAYMENT_REQUIRED', 'JSON export needs a purchase.') : { status: 200, data: ready }));
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Export JSON/ }));
    expect(await screen.findByText('JSON export needs a purchase.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buy a JSON export · Rs. 199 + GST' })).toBeInTheDocument();
  });
});

describe('what next', () => {
  it('shows the one score and the next step, and every card opens a page', async () => {
    setup(() => ({ status: 200, data: ready }), '/next');
    expect(await screen.findByText('2 · Your CV score: 78')).toBeInTheDocument();
    expect(screen.queryByText(/CV strength/)).not.toBeInTheDocument();
    expect(screen.getByText(/The check "Contact details complete" is not passed yet \(\+4\)\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Go to your dashboard/ })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: /Align your CV to a job spec/ })).toHaveAttribute('href', '/align');
    expect(screen.queryByRole('button')).not.toBeInTheDocument(); // cards are the action; no buttons
  });

  it('still works, without numbers, if the dashboard cannot be loaded', async () => {
    setup((req) => (req.url === '/api/dashboard' ? apiError(500, 'SERVER_ERROR') : { status: 204 }), '/next');
    expect(await screen.findByRole('link', { name: /Go to your dashboard/ })).toBeInTheDocument();
    expect(screen.queryByText(/Your CV score:/)).not.toBeInTheDocument();
  });
});
