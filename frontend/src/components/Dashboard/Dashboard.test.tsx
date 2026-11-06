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
  cv_strength: {
    percent: 64,
    sections: [
      { key: 'experience', label: 'Work experience', points: 10, max: 30, complete: false, advice: 'Add the start and end dates to your role as Analyst at Acme.' },
      { key: 'contact', label: 'Contact and headline', points: 10, max: 15, complete: false, advice: 'Add your headline. The headline is the line under your name that says what you do.' },
    ],
    next_step: { section: 'experience', points: 20, text: 'Add a role with its title, employer and dates to reach 84%.' },
  },
  ats: {
    score: 78,
    framework: 'ats-framework-v2',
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
  it('shows CV strength with its next step and the ATS score with its first fix', async () => {
    setup(() => ({ status: 200, data: ready }));
    // both cards: a ring for the overall score, bars for the areas to improve
    expect(await screen.findByRole('img', { name: 'CV strength 64 out of 100' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'ATS format score 78 out of 100' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'CV strength: Work experience' })).toHaveAttribute('aria-valuenow', '33');
    expect(screen.getByText(/Add a role with its title, employer and dates to reach 84%\./)).toBeInTheDocument();
    // each area to improve says exactly what is missing
    expect(screen.getByText('Add the start and end dates to your role as Analyst at Acme.')).toBeInTheDocument();
    expect(screen.getByText(/The headline is the line under your name that says what you do\./)).toBeInTheDocument();
    expect(screen.getByText(/Recommended first fix: Add your phone\. \(\+4\)/)).toBeInTheDocument();
    expect(screen.queryByText(/compliant|compliance/i)).not.toBeInTheDocument();
  });

  it('offers Align to a job as a small card that opens its own screen', async () => {
    setup(() => ({ status: 200, data: ready }));
    const card = await screen.findByRole('link', { name: /Align to a job.*Rs\. 199/s });
    expect(card).toHaveAttribute('href', '/align');
    expect(screen.queryByPlaceholderText(/Paste the job description/)).not.toBeInTheDocument(); // the paste box is on its own screen
  });

  it('lets the user upload a new CV from the dashboard, after the replace warning, then opens the Canvas', async () => {
    const calls = setup((req) =>
      req.method === 'post' && req.url === '/api/cv/upload' ? { status: 201, data: {} } : { status: 200, data: ready },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'New CV' }));
    expect(screen.getByText('What should happen to your current CV?')).toBeInTheDocument();
    await user.upload(
      screen.getByTestId('replace-cv-input'),
      new File(['%PDF-1.4'], 'new.pdf', { type: 'application/pdf' }),
    );
    await user.click(screen.getByRole('button', { name: 'Upload and replace' }));
    expect(await screen.findByRole('heading', { name: 'Canvas page' })).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'post' && c.url === '/api/cv/upload')).toBe(true);
  });

  it('lists what to fix under each bar when the user has credits, then the recommended first fix', async () => {
    setup(() => ({
      status: 200,
      data: {
        ...ready,
        ats: {
          score: 72, framework: 'ats-framework-v2',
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
          first_fix: { check_id: 'A7', text: 'Add numbers (results, team size, percentages) to more bullets.', points: 10 },
        },
      },
    }));
    const searchability = await screen.findByRole('list', { name: 'Searchability issues' });
    expect(within(searchability).getByText('Contact details complete')).toBeInTheDocument();
    expect(within(searchability).getByText('Add your phone.')).toBeInTheDocument();
    const writing = screen.getByRole('list', { name: 'Writing issues' });
    expect(within(writing).getAllByRole('listitem')).toHaveLength(2);
    expect(within(writing).getByText('Achievements have numbers')).toBeInTheDocument();
    expect(screen.queryByText('Text can be read in order')).not.toBeInTheDocument(); // passing checks are not listed
    expect(screen.getByText(/Recommended first fix: Add numbers/)).toBeInTheDocument();
  });

  it('lists every CV strength issue with the points it adds and a button to the right place in the Canvas', async () => {
    setup(() => ({
      status: 200,
      data: {
        ...ready,
        cv_strength: {
          percent: 56,
          sections: [
            {
              key: 'contact', label: 'Contact and headline', points: 10, max: 20, complete: false, advice: 'x',
              issues: [
                { label: 'Phone number', points: 5, advice: 'Add your phone number.', target: 'personal' },
                { label: 'Headline', points: 5, advice: 'Add your headline.', target: 'personal' },
              ],
            },
            {
              key: 'skills', label: 'Skills', points: 6, max: 10, complete: false, advice: 'x',
              issues: [{ label: 'At least 5 skills', points: 4, advice: 'Add 2 more skills (at least 5).', target: 'skills' }],
            },
            { key: 'summary', label: 'Professional summary', points: 10, max: 10, complete: true, advice: null, issues: [] },
          ],
          next_step: { section: 'contact', points: 5, text: 'Add your phone number.', target: 'personal' },
        },
      },
    }));
    const contact = await screen.findByRole('list', { name: 'Contact and headline issues' });
    expect(within(contact).getAllByRole('listitem')).toHaveLength(2);
    expect(within(contact).getByText('Phone number')).toBeInTheDocument();
    expect(within(contact).getAllByText('+5')).toHaveLength(2);
    expect(screen.getByText('2 issues to fix')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Professional summary issues' })).not.toBeInTheDocument(); // complete: not listed
    expect(screen.getByText(/Recommended next step:/).closest('p')).toHaveTextContent('Add your phone number. (+5)');
    const user = userEvent.setup();
    await user.click(within(screen.getByRole('list', { name: 'Skills issues' })).getByRole('button', { name: 'Go to skills' }));
    expect(await screen.findByRole('heading', { name: 'Canvas page ?go=skills' })).toBeInTheDocument();
  });

  it('puts a Go to button under each ATS issue that is fixed in the Canvas', async () => {
    setup(() => ({
      status: 200,
      data: {
        ...ready,
        ats: {
          score: 72, framework: 'ats-framework-v2', first_fix: null,
          groups: [
            { key: 'searchability', label: 'Searchability', points: 24, max: 28, percent: 86, issues: 1 },
            { key: 'writing', label: 'Writing', points: 10, max: 20, percent: 49, issues: 2 },
          ],
          checks: [
            { id: 'A3', label: 'Contact details complete', passed: false, points: 7, max: 11, fix: 'Add your phone.', group: 'searchability', fix_kind: 'go_contact' },
            { id: 'A7', label: 'Achievements have numbers', passed: false, points: 0, max: 10, fix: 'Add numbers.', group: 'writing', fix_kind: 'go_experience' },
            { id: 'A9', label: 'Bullets are 15 to 30 words', passed: false, points: 2, max: 5, fix: 'Split long bullets.', group: 'writing', fix_kind: null },
          ],
        },
      },
    }));
    const searchability = await screen.findByRole('list', { name: 'Searchability issues' });
    const user = userEvent.setup();
    expect(within(screen.getByRole('list', { name: 'Writing issues' })).getAllByRole('button')).toHaveLength(1); // none for A9
    await user.click(within(searchability).getByRole('button', { name: 'Go to contact details' }));
    expect(await screen.findByRole('heading', { name: 'Canvas page ?go=personal' })).toBeInTheDocument();
  });

  it('the completeness issues of the one score get Go to buttons too', async () => {
    setup(() => ({
      status: 200,
      data: {
        ...ready,
        ats: {
          score: 74, framework: 'ats-framework-v3', first_fix: null,
          groups: [{ key: 'completeness', label: 'Completeness', points: 11, max: 21, percent: 52, issues: 2 }],
          checks: [
            { id: 'C2', label: 'At least 5 skills', passed: false, points: 2, max: 6, fix: 'Add 3 more skills (at least 5).', group: 'completeness', fix_kind: 'go_skills' },
            { id: 'C3', label: 'Education present', passed: false, points: 0, max: 5, fix: 'Add your education.', group: 'completeness', fix_kind: 'go_education' },
          ],
        },
      },
    }));
    const list = await screen.findByRole('list', { name: 'Completeness issues' });
    const user = userEvent.setup();
    expect(within(list).getByRole('button', { name: 'Go to education' })).toBeInTheDocument();
    await user.click(within(list).getByRole('button', { name: 'Go to skills' }));
    expect(await screen.findByRole('heading', { name: 'Canvas page ?go=skills' })).toBeInTheDocument();
  });

  it('names the update and new-CV actions plainly', async () => {
    setup(() => ({ status: 200, data: ready }));
    expect(await screen.findByText('Update existing CV or start afresh')).toBeInTheDocument();
    expect(screen.getByText('Make changes to your CV in canvas or start from scratch with a new CV.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Update CV' })).toHaveAttribute('href', '/canvas');
    expect(screen.getByRole('button', { name: 'New CV' })).toBeInTheDocument();
  });

  it('says how many issues there are, never "Every check passes", when the details are locked', async () => {
    setup(() => ({
      status: 200,
      data: {
        ...ready,
        ats: {
          score: 62, framework: 'ats-framework-v2', checks: [], first_fix: null, details_locked: true,
          groups: [
            { key: 'searchability', label: 'Searchability', points: 20, max: 21, percent: 97, issues: 1 },
            { key: 'writing', label: 'Writing', points: 0, max: 38, percent: 0, issues: 5 },
          ],
          teaser: { issues: 6, points: 38, group: 'Writing', fix_points: 10, fix_preview: 'Start 3 of your', free_fix: null },
        },
      },
    }));
    expect(await screen.findByText(/6 issues found\. Fixing them can add up to \+38 points\./)).toBeInTheDocument();
    expect(screen.queryByText('Every check passes.')).not.toBeInTheDocument();
    // a group at 0% still shows its percentage and a bar
    expect(screen.getByTestId('pct-writing')).toHaveTextContent('0%');
  });

  it('shows the error and stays on the dashboard when the new CV cannot be uploaded', async () => {
    setup((req) =>
      req.method === 'post' && req.url === '/api/cv/upload'
        ? apiError(415, 'UNSUPPORTED_FILE_TYPE', 'Only PDF and DOCX files are supported.')
        : { status: 200, data: ready },
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'New CV' }));
    await user.upload(
      screen.getByTestId('replace-cv-input'),
      new File(['%PDF-1.4'], 'new.pdf', { type: 'application/pdf' }),
    );
    await user.click(screen.getByRole('button', { name: 'Upload and replace' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Only PDF and DOCX files are supported.');
    expect(screen.getByRole('img', { name: 'CV strength 64 out of 100' })).toBeInTheDocument();
  });

  it('shows the upload prompt, not a 0% score, when there is no CV', async () => {
    setup(() => ({ status: 200, data: { state: 'no_cv', plan: 'free', cv_strength: null, ats: null } }));
    expect(await screen.findByRole('heading', { name: 'Start with your CV' })).toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
    expect(screen.queryByText('ATS format score')).not.toBeInTheDocument();
  });

  it('says so while the CV is being read and when it could not be read', async () => {
    setup(() => ({ status: 200, data: { state: 'parsing', plan: 'free', cv_strength: null, ats: null } }));
    expect(await screen.findByText(/We are reading your CV/)).toBeInTheDocument();
  });

  it('offers manual entry when the CV could not be read', async () => {
    setup(() => ({ status: 200, data: { state: 'needs_details', plan: 'free', cv_strength: null, ats: null } }));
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
    await user.click(await screen.findByRole('button', { name: 'Download PDF (free)' }));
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
  it('names the real section and check that are not complete, and every card opens a page', async () => {
    setup(() => ({ status: 200, data: ready }), '/next');
    expect(await screen.findByText('2 · CV strength: 64%')).toBeInTheDocument();
    expect(screen.getByText(/Work experience adds 20 points\./)).toBeInTheDocument();
    expect(screen.getByText('3 · ATS format score: 78')).toBeInTheDocument();
    expect(screen.getByText(/The check "Contact details complete" is not passed yet \(\+4\)\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Go to your dashboard/ })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: /Align your CV to a job spec/ })).toHaveAttribute('href', '/align');
    expect(screen.queryByRole('button')).not.toBeInTheDocument(); // cards are the action; no buttons
  });

  it('still works, without numbers, if the dashboard cannot be loaded', async () => {
    setup((req) => (req.url === '/api/dashboard' ? apiError(500, 'SERVER_ERROR') : { status: 204 }), '/next');
    expect(await screen.findByRole('link', { name: /Go to your dashboard/ })).toBeInTheDocument();
    expect(screen.queryByText(/CV strength:/)).not.toBeInTheDocument();
  });
});
