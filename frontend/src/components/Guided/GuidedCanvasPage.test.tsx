import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useUploadStore } from '../../store/uploadStore';
import { GuidedCanvasPage } from './GuidedCanvasPage';
import { apiError, mockHttp, sampleBalance, sampleUser } from '../../test/mockHttp';
import { useAuthStore } from '../../store/authStore';
import { emptyDraft } from '../../types/cvDraft';
import type { AtsCheck, AtsScore, CV } from '../../types';

const NOW = '• Led it';
const PROPOSED = '• Led the e-commerce replatforming programme for a retail client in four markets, managing 14 engineers.';

const draft = {
  ...emptyDraft('a@b.co'),
  personal: { ...emptyDraft().personal, name: 'Anita Rao', headline: 'Delivery Manager' },
  summary: 'Delivery manager with eight years in retail.',
  experience: [{ id: 'e1', title: 'Manager', company: 'Northwind', start: '2021-03', end: '', current: 'true', description: NOW }],
  skills: ['SQL'],
};
const cv: CV = {
  id: 'cv1', title: 'My CV', privacy: 'public', parsing_status: 'not_uploaded', parsing_error: null,
  parsing_parts: { basics: 'complete', experience: 'complete', extras: 'complete' }, json_resume: {},
  content: draft, applied_parts: [], content_updated_at: null, created_at: '2026-01-01T00:00:00Z',
};

const check = (id: string, over: Partial<AtsCheck> = {}): AtsCheck => ({
  id, label: `Check ${id}`, passed: false, points: 0, max: 6, fix: `Fix ${id}`, group: 'writing', fix_kind: 'improve_wording', ...over,
});
const score = (n: number, checks: AtsCheck[]): AtsScore => ({
  score: n, framework: 'ats-framework-v3', first_fix: null, checks,
  groups: [
    { key: 'completeness', label: 'Completeness', points: 10, max: 21, percent: 48, issues: 1 },
    { key: 'writing', label: 'Writing', points: 10, max: 40, percent: 25, issues: 2 },
  ],
});
const failing = [
  check('A6'), check('A9', { max: 4 }),
  check('C2', { group: 'completeness', fix_kind: 'go_skills', max: 5 }),
];
const suggestion = (over = {}) => ({
  id: 's1', field: 'experience', entry_id: 'e1', original: NOW, suggested: PROPOSED, changed: true, status: 'pending', created_at: '', ...over,
});

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function open(
  handlers: { answers?: (body: unknown) => { status: number; data?: unknown }; suggestions?: (body: unknown) => { status: number; data?: unknown }; scores?: AtsScore[]; afterUpload?: CV; cv?: CV } = {},
) {
  useAuthStore.getState().setAuth('t', sampleUser);
  useUploadStore.setState({ pendingFile: null, status: 'idle', error: null });
  let asked = 0;
  let current: CV = handlers.cv ?? cv;
  const scores = handlers.scores ?? [score(60, failing)];
  const calls = mockHttp((req) => {
    if (req.url === '/api/billing/balance') return { status: 200, data: sampleBalance };
    if (req.url === '/api/ats') return { status: 200, data: { before: null, after: scores[Math.min(asked++, scores.length - 1)] } };
    if (req.method === 'post' && req.url === '/api/suggestions/from-answers') {
      return handlers.answers?.(req.data) ?? { status: 201, data: suggestion({ original: '' }) };
    }
    if (req.method === 'post' && req.url === '/api/suggestions') return handlers.suggestions?.(req.data) ?? { status: 201, data: suggestion() };
    if (req.method === 'post' && req.url === '/api/ats/preview') {
      return { status: 200, data: { score_now: 60, score_after: 70, checks_now: [], checks_after: [] } };
    }
    if (req.method === 'patch' && req.url.startsWith('/api/suggestions/')) return { status: 200, data: {} };
    if (req.method === 'post' && req.url === '/api/cv/upload' && handlers.afterUpload) {
      current = handlers.afterUpload;
      return { status: 201, data: current };
    }
    return { status: 200, data: current };
  });
  render(
    <MemoryRouter initialEntries={['/canvas/guided']}>
      <Routes>
        <Route path="/canvas/guided" element={<GuidedCanvasPage />} />
        <Route path="/canvas/advanced" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  );
  return calls;
}

const waitMenu = () => screen.findByText(/Where should we start\?/, {}, { timeout: 4000 });

describe('guided Canvas', () => {
  beforeEach(() => sessionStorage.clear());

  it('shows the one score with its areas, and the options with the most each could add', async () => {
    open();
    expect(await waitMenu()).toHaveTextContent('Your CV is at 60');
    expect(screen.getByTestId('guided-score')).toHaveTextContent('60');
    expect(screen.getByRole('progressbar', { name: 'Completeness' })).toHaveAttribute('aria-valuenow', '48');
    const jobs = screen.getByRole('button', { name: /Rewrite your job descriptions/ });
    expect(jobs).toHaveTextContent('up to +10'); // A6 6 + A9 4
    const missing = screen.getByRole('link', { name: /Other details only you know/ });
    expect(missing).toHaveAttribute('href', '/canvas/advanced?go=skills');
    expect(missing).toHaveTextContent(/opens the Advanced editor/);
    expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Led it'); // the live CV
  });

  it('shows what we propose with word counts and the score it would give; nothing changes until Apply', async () => {
    const calls = open();
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Rewrite your job descriptions/ }));
    const proposed = await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 });
    expect(proposed).toHaveTextContent('replatforming');
    expect(within(proposed).getByText('15 words')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Now' })).getByText('2 words')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('predicted')).toHaveTextContent('Score if you apply: 60 → 70'));
    expect(screen.getByTestId('preview-scroll')).not.toHaveTextContent('replatforming');
    expect(calls.some((c) => c.method === 'patch' && c.url.startsWith('/api/suggestions/'))).toBe(false); // nothing charged
  });

  it('Apply takes the credit, puts the text in the CV, works the score out again and marks the option done', async () => {
    const calls = open({ scores: [score(60, failing), score(71, [check('C2', { group: 'completeness', fix_kind: 'go_skills' })])] });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Rewrite your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    await waitFor(() => expect(screen.getByTestId('guided-score')).toHaveTextContent('71'), { timeout: 5000 });
    expect(calls.find((c) => c.method === 'patch' && c.url === '/api/suggestions/s1')?.data).toEqual({ status: 'accepted' });
    expect(screen.getByTestId('preview-scroll')).toHaveTextContent('replatforming');
    expect(await screen.findByText(/What next\?/)).toHaveTextContent('Your CV is at 71');
    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.getByTestId('score-note')).toHaveTextContent('+11 since you started');
  }, 20000);

  it('keeps "Done" when the user leaves for the Advanced editor and comes back', async () => {
    open({ scores: [score(60, failing), score(71, failing)] });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Rewrite your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    expect(await screen.findByText(/What next\?/, {}, { timeout: 5000 })).toBeInTheDocument();
    cleanup(); // the page is left (new mount on return)
    open({ scores: [score(71, failing)] });
    expect(await screen.findByText(/What next\?/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rewrite your job descriptions/ })).not.toBeInTheDocument();
  }, 30000);

  it('moves the focus to the new heading when the guide goes to another screen, but not when the page opens', async () => {
    open();
    const user = userEvent.setup();
    await waitMenu();
    expect(document.activeElement?.tagName).not.toBe('H2'); // the page load does not take the focus
    await user.click(screen.getByRole('button', { name: /Rewrite your job descriptions/ }));
    await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 });
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Rewrite' }));
  }, 20000);

  it('Skip declines it, changes nothing and goes back to the options', async () => {
    const calls = open();
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Rewrite your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Skip' }, { timeout: 4000 }));
    expect(await screen.findByText(/Nothing was changed/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'patch' && c.url === '/api/suggestions/s1')?.data).toEqual({ status: 'declined' });
    expect(screen.getByTestId('preview-scroll')).not.toHaveTextContent('replatforming');
  });

  it('a text that is already fine is skipped without a screen, and nothing is charged', async () => {
    open({ suggestions: () => ({ status: 201, data: suggestion({ changed: false, suggested: NOW }) }) });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Rewrite your job descriptions/ }));
    expect(await screen.findByText(/Nothing was changed/, {}, { timeout: 4000 })).toBeInTheDocument();
  });

  it('a summary we cannot shorten says so, instead of only "Nothing was changed"', async () => {
    const long = { ...cv, content: { ...draft, summary: Array(120).fill('word').join(' ') } };
    open({ cv: long, scores: [score(60, [check('A13', { fix_kind: 'go_summary', group: 'writing' })])],
      suggestions: () => ({ status: 201, data: suggestion({ field: 'summary', entry_id: null, changed: false, suggested: 'x' }) }) });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Shorten your summary/ }));
    expect(await screen.findByText(/could not shorten your summary/, {}, { timeout: 4000 })).toBeInTheDocument();
  }, 20000);

  it('without a credit, the first AI step offers to buy credits', async () => {
    open({ suggestions: () => apiError(402, 'PAYMENT_REQUIRED', "You've used your free suggestion for this month.") });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Rewrite your job descriptions/ }));
    expect(await screen.findByRole('link', { name: /Buy 20 suggestion credits/ }, { timeout: 4000 })).toBeInTheDocument();
  });

  it('"add what is missing" opens the Advanced editor at that section', async () => {
    open();
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('link', { name: /Other details only you know/ }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/canvas/advanced?go=skills');
  });

  it('a new CV starts the guide again: nothing stays "Done", and the score is the new CV\'s', async () => {
    const other: CV = {
      ...cv, id: 'cv2', title: 'Another CV',
      content: { ...draft, personal: { ...draft.personal, name: 'Someone Else' }, experience: [{ ...draft.experience[0], id: 'x1', description: '• Ran it' }] },
    };
    open({ scores: [score(60, failing), score(71, [failing[2]]), score(48, failing)], afterUpload: other });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Rewrite your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    expect(await screen.findByText(/What next\?/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Upload new CV' }));
    const dialog = screen.getByRole('dialog', { name: 'Upload a new CV' });
    await user.upload(within(dialog).getByTestId('replace-cv-input'), new File(['%PDF-1.4'], 'new.pdf', { type: 'application/pdf' }));
    await user.click(within(dialog).getByRole('button', { name: 'Upload and replace' }));

    expect(await screen.findByText(/Where should we start\?/, {}, { timeout: 8000 })).toHaveTextContent('Your CV is at 48');
    expect(screen.queryByText('Done')).not.toBeInTheDocument();
    expect(screen.getByTestId('score-note')).toBeEmptyDOMElement(); // no "+N since you started" carried over
    expect(screen.getByRole('button', { name: /Rewrite your job descriptions/ })).toBeInTheDocument();
  }, 30000);

  it('the next confirm screen starts from the CV with the first rewrite already saved in it', async () => {
    const SECOND = '• Built the order portal for the retail client in six markets, managing a team of eight engineers.';
    const two: CV = {
      ...cv,
      content: { ...draft, experience: [
        { id: 'e1', title: 'Manager', company: 'Northwind', start: '2021-03', end: '', current: 'true', description: NOW },
        { id: 'e2', title: 'Lead', company: 'Harbor', start: '2018-01', end: '2021-02', description: '• Built it' },
      ] },
    };
    const calls = open({
      cv: two,
      scores: [score(60, failing), score(71, failing)],
      suggestions: (body) => {
        const b = body as { entry_id: string; text: string };
        return { status: 201, data: suggestion({ id: `s-${b.entry_id}`, entry_id: b.entry_id, original: b.text, suggested: b.entry_id === 'e1' ? PROPOSED : SECOND }) };
      },
    });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Rewrite your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    // the second screen is the second job
    expect(await screen.findByText(/Lead at Harbor · 2 of 2/, {}, { timeout: 6000 })).toBeInTheDocument();
    await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 });
    await waitFor(() => expect(screen.getByTestId('predicted')).not.toBeEmptyDOMElement());
    const saved = calls.findIndex((c) => c.method === 'patch' && c.url === '/api/cv' && JSON.stringify(c.data).includes('replatforming'));
    const secondPreview = calls.map((c, i) => [c, i] as const).filter(([c]) => c.method === 'post' && c.url === '/api/ats/preview')[1]?.[1];
    expect(saved).toBeGreaterThan(-1); // the first rewrite was saved...
    expect(secondPreview).toBeGreaterThan(saved); // ...before the second screen asked what the score would be
  }, 30000);

  describe('stage 5: answers, free additions and fixing a detail', () => {
    const emptyRole: CV = {
      ...cv,
      content: { ...draft, experience: [{ id: 'e1', title: 'Manager', company: 'Northwind', start: '2021-03', end: '', current: 'true', description: '' }], skills: [], education: [] },
    };
    const wanting = [check('A6'), check('C2', { group: 'completeness', fix_kind: 'go_skills', max: 5 }), check('C3', { group: 'completeness', fix_kind: 'go_education', max: 4 })];

    it('asks three questions for a role without a description, writes it from the answers and applies it on confirm', async () => {
      const calls = open({ cv: emptyRole, scores: [score(50, wanting), score(62, [])] });
      const user = userEvent.setup();
      await waitMenu();
      const names = screen.getAllByRole('button').map((b) => b.textContent ?? '');
      expect(names.find((n) => /^(Add what is missing|Rewrite|Write|Shorten)/.test(n))).toMatch(/^Add what is missing/); // first option
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      expect(screen.getByRole('heading', { name: 'Tell us about Manager at Northwind' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Add to my CV (free)' })).toBeDisabled(); // nothing typed yet
      await user.type(screen.getByLabelText('What did you do in this role?'), 'Ran the delivery team');
      await user.type(screen.getByLabelText('Tools or methods you used'), 'Jira');
      await user.type(screen.getByLabelText(/Skills to add/), 'Excel, SQL');
      await user.type(screen.getByLabelText('Degree'), 'BSc Computer Science');
      await user.type(screen.getByLabelText('School or university'), 'Pune University');
      await user.click(screen.getByRole('button', { name: 'Write it for me' }));
      expect(await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 })).toHaveTextContent('replatforming');
      expect(calls.find((c) => c.url === '/api/suggestions/from-answers')?.data).toMatchObject({
        field: 'experience', entry_id: 'e1', did: 'Ran the delivery team', tools: 'Jira', numbers: '',
        context: { title: 'Manager', company: 'Northwind' },
      });
      expect(screen.getByRole('region', { name: 'Added to Skills' })).toHaveTextContent('Excel, SQL');
      expect(screen.getByRole('region', { name: 'Added to Education' })).toHaveTextContent('BSc Computer Science, Pune University');
      const preview = calls.find((c) => c.url === '/api/ats/preview')?.data as { changes: { field: string; text: string }[] };
      expect(preview.changes.map((x) => x.field)).toEqual(['experience', 'skills', 'education']); // one prediction for everything
      expect(calls.some((c) => c.method === 'patch' && c.url.startsWith('/api/suggestions/'))).toBe(false); // nothing charged yet
      await user.click(screen.getByRole('button', { name: 'Apply (1 credit)' }));
      await waitFor(() => expect(screen.getByTestId('preview-scroll')).toHaveTextContent('replatforming'), { timeout: 5000 });
      expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Pune University'); // added with the role
      expect(calls.find((c) => c.method === 'patch' && c.url === '/api/suggestions/s1')?.data).toEqual({ status: 'accepted' });
      expect(calls.find((c) => c.url === '/api/events' && JSON.stringify(c.data).includes('guide_correction_applied'))?.data).toEqual({
        event: 'guide_correction_applied', option: 'missing', source: 'answers',
      });
    }, 30000);

    it('alerts, and still allows applying, when the text has names or numbers the answers lack', async () => {
      open({ cv: emptyRole, scores: [score(50, wanting)], answers: () => ({ status: 201, data: suggestion({ original: '', missing_details: ['Tableau', '40'] }) }) });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      await user.type(screen.getByLabelText('What did you do in this role?'), 'Ran the team');
      await user.click(screen.getByRole('button', { name: 'Write it for me' }));
      expect(await screen.findByRole('note', {}, { timeout: 4000 })).toHaveTextContent('Tableau, 40 are not in what you told us');
      expect(screen.getByRole('button', { name: 'Apply (1 credit)' })).toBeEnabled();
    }, 20000);

    it('"Change my answers" goes back to the questions with the answers kept', async () => {
      open({ cv: emptyRole, scores: [score(50, wanting)] });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      await user.type(screen.getByLabelText('What did you do in this role?'), 'Ran the team');
      await user.click(screen.getByRole('button', { name: 'Write it for me' }));
      await user.click(await screen.findByRole('button', { name: 'Change my answers' }, { timeout: 4000 }));
      expect(screen.getByLabelText('What did you do in this role?')).toHaveValue('Ran the team');
    }, 20000);

    it('adds only skills for free when no role needs writing: no credit, no AI call, and the CV changes', async () => {
      const skillsOnly: CV = { ...emptyRole, content: { ...emptyRole.content, experience: [{ ...(emptyRole.content as typeof draft).experience[0], description: '• Led it' }] } };
      const calls = open({ cv: skillsOnly, scores: [score(50, wanting)] });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      await user.type(screen.getByLabelText(/Skills to add/), 'Excel, SQL');
      await user.click(screen.getByRole('button', { name: 'Add to my CV (free)' }));
      expect(await screen.findByText(/What next\?/)).toBeInTheDocument();
      expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Excel');
      // no credit taken and nothing written from answers (the next option is only prefetched, uncharged)
      expect(calls.some((c) => c.url === '/api/suggestions/from-answers' || (c.method === 'patch' && c.url.startsWith('/api/suggestions')))).toBe(false);
      expect(calls.find((c) => c.url === '/api/events' && JSON.stringify(c.data).includes('"source":"free"'))).toBeTruthy();
    }, 20000);

    it('Fix a detail shows the current value, before and after, and applies it free', async () => {
      const calls = open({ cv: emptyRole, scores: [score(50, wanting)] });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: 'Fix a detail' }));
      expect(screen.getByRole('region', { name: 'Manager at Northwind' })).toBeInTheDocument(); // grouped by job
      await user.click(within(screen.getByRole('region', { name: 'Manager at Northwind' })).getByRole('button', { name: /Employer\s*Northwind/ }));
      await user.clear(screen.getByLabelText('Employer'));
      await user.type(screen.getByLabelText('Employer'), 'Contoso');
      expect(screen.getByText('Contoso', { selector: 'p' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Apply (free)' }));
      await waitFor(() => expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Contoso'));
      expect(calls.some((c) => c.url.startsWith('/api/suggestions'))).toBe(false);
      expect(calls.find((c) => c.url === '/api/events' && JSON.stringify(c.data).includes('detail_fixed'))?.data).toEqual({
        event: 'detail_fixed', option: 'role', source: 'free',
      });
    }, 20000);
  });
});
