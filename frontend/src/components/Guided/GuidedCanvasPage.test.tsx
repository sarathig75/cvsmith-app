import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useUploadStore } from '../../store/uploadStore';
import { GuidedCanvasPage } from './GuidedCanvasPage';
import { apiError, mockHttp, sampleBalance, sampleUser } from '../../test/mockHttp';
import { useAuthStore } from '../../store/authStore';
import { emptyDraft } from '../../types/cvDraft';
import { hashText } from '../../utils/rewritten';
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
  parsing_parts: { basics: 'complete', experience: 'complete', extras: 'complete' },
  content: draft,  content_updated_at: null, created_at: '2026-01-01T00:00:00Z',
};

const check = (id: string, over: Partial<AtsCheck> = {}): AtsCheck => ({
  id, label: `Check ${id}`, passed: false, points: 0, max: 6, fix: `Fix ${id}`, group: 'writing', fix_kind: 'improve_wording', ...over,
});
/** A passing check that makes the points available add up to 100, so a check point is a score point (the scale is 1). */
const rest = (checks: AtsCheck[]): AtsCheck => ({
  id: 'A1', label: 'Rest', passed: true, points: 5, max: Math.max(100 - checks.reduce((n, c) => n + c.max, 0), 5), fix: null, group: 'searchability',
});
const score = (n: number, checks: AtsCheck[]): AtsScore => ({
  score: n, framework: 'ats-framework-v3', first_fix: null, checks: [...checks, rest(checks)],
  groups: [
    { key: 'completeness', label: 'Completeness', points: 10, max: 21, percent: 48, issues: 1 },
    { key: 'writing', label: 'Writing', points: 10, max: 40, percent: 25, issues: 2 },
  ],
});
const failing = [
  check('A6'), check('A9', { max: 4 }),
  check('A2', { label: 'Standard section headings', group: 'searchability', fix_kind: 'go_sections', max: 5 }),
];
const suggestion = (over = {}) => ({
  id: 's1', field: 'experience', entry_id: 'e1', original: NOW, suggested: PROPOSED, changed: true, status: 'pending', created_at: '', ...over,
});

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}

function open(
  handlers: { scoreGate?: Promise<unknown>; weak?: { field: string; entry_id: string | null; text: string; kinds: string[]; reasons: string[] }[]; spelling?: (items: { id: string; text: string }[]) => { id: string; wrong: string; right: string }[]; preview?: { now: number; after: number }; facts?: (body: unknown) => { status: number; data?: unknown }; answers?: (body: unknown) => { status: number; data?: unknown }; suggestions?: (body: unknown) => { status: number; data?: unknown }; scores?: AtsScore[]; afterUpload?: CV; cv?: CV } = {},
) {
  useAuthStore.getState().setAuth('t', sampleUser);
  useUploadStore.setState({ pendingFile: null, status: 'idle', error: null });
  let asked = 0;
  let current: CV = handlers.cv ?? cv;
  const scores = handlers.scores ?? [score(60, failing)];
  const calls = mockHttp((req) => {
    if (req.url === '/api/billing/balance') return { status: 200, data: sampleBalance };
    if (req.url === '/api/ats') {
      const reply = { status: 200, data: { before: null, after: scores[Math.min(asked++, scores.length - 1)] ?? null } };
      return handlers.scoreGate ? handlers.scoreGate.then(() => reply) : reply;
    }
    if (req.method === 'get' && req.url === '/api/suggestions/weak-bullets') return { status: 200, data: handlers.weak ?? [] };
    if (req.method === 'post' && req.url === '/api/spelling/check') {
      return { status: 200, data: { issues: handlers.spelling?.((req.data as { items: { id: string; text: string }[] }).items) ?? [] } };
    }
    if (req.method === 'post' && req.url === '/api/suggestions/add-facts') {
      return handlers.facts?.(req.data) ?? { status: 201, data: suggestion() };
    }
    if (req.method === 'post' && req.url === '/api/suggestions/from-answers') {
      return handlers.answers?.(req.data) ?? { status: 201, data: suggestion({ original: '' }) };
    }
    if (req.method === 'post' && req.url === '/api/suggestions') return handlers.suggestions?.(req.data) ?? { status: 201, data: suggestion() };
    if (req.method === 'post' && req.url === '/api/ats/preview') {
      return { status: 200, data: { score_now: handlers.preview?.now ?? 60, score_after: handlers.preview?.after ?? 70, checks_now: [], checks_after: [] } };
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

const waitMenu = () => screen.findByText(/Where should we start to improve/, {}, { timeout: 4000 });

describe('guided Canvas', () => {
  beforeEach(() => sessionStorage.clear());

  it('shows the one score with its areas, and the options with the most each could add', async () => {
    open();
    expect(await waitMenu()).toHaveTextContent('Your ATS score is 60/100');
    expect(screen.getByTestId('guided-score')).toHaveTextContent('60');
    expect(screen.getByRole('progressbar', { name: 'Completeness' })).toHaveAttribute('aria-valuenow', '48');
    const jobs = screen.getByRole('button', { name: /Improve your job descriptions/ });
    expect(jobs).toHaveTextContent('up to +10'); // A6 6 + A9 4
    const missing = screen.getByRole('link', { name: /More to check in the Advanced editor/ });
    expect(missing).toHaveAttribute('href', '/canvas/advanced?go=experience');
    expect(missing).toHaveTextContent(/opens the Advanced editor/);
    expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Led it'); // the live CV
  });

  it('shows what we propose with word counts and the score it would give; nothing changes until Apply', async () => {
    const calls = open();
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    const proposed = await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 });
    expect(proposed).toHaveTextContent('replatforming');
    expect(within(proposed).getByText('15 words')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Now' })).getByText('2 words')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('predicted')).toHaveTextContent('Score if you apply: 60 → 70'));
    expect(screen.getByTestId('preview-scroll')).not.toHaveTextContent('replatforming');
    expect(calls.some((c) => c.method === 'patch' && c.url.startsWith('/api/suggestions/'))).toBe(false); // nothing charged
  });

  it('when a correction does not change the score on its own, it says why and that Skip keeps the credit', async () => {
    open({ preview: { now: 74, after: 74 } });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 });
    await waitFor(() => expect(screen.getByTestId('predicted')).toHaveTextContent('Score if you apply: 74 → 74'));
    expect(screen.getByTestId('no-gain')).toHaveTextContent('checks count in steps');
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
  }, 20000);

  it('Apply takes the credit, puts the text in the CV, works the score out again and marks the option done', async () => {
    const calls = open({ scores: [score(60, failing), score(71, [check('A2', { group: 'searchability', fix_kind: 'go_sections' })])] });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    await waitFor(() => expect(screen.getByTestId('guided-score')).toHaveTextContent('71'), { timeout: 5000 });
    expect(calls.find((c) => c.method === 'patch' && c.url === '/api/suggestions/s1')?.data).toEqual({ status: 'accepted' });
    expect(screen.getByTestId('preview-scroll')).toHaveTextContent('replatforming');
    expect(await screen.findByText(/What should we improve next\?/)).toHaveTextContent('Your ATS score is 71/100');
    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.getByTestId('score-note')).toHaveTextContent('+11 since you started');
  }, 20000);

  it('keeps "Done" when the user leaves for the Advanced editor and comes back', async () => {
    open({ scores: [score(60, failing), score(71, failing)] });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    expect(await screen.findByText(/What should we improve next\?/, {}, { timeout: 5000 })).toBeInTheDocument();
    cleanup(); // the page is left (new mount on return)
    open({ scores: [score(71, failing)] });
    expect(await screen.findByText(/What should we improve next\?/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Improve your job descriptions/ })).not.toBeInTheDocument();
  }, 30000);

  it('moves the focus to the new heading when the guide goes to another screen, but not when the page opens', async () => {
    open();
    const user = userEvent.setup();
    await waitMenu();
    expect(document.activeElement?.tagName).not.toBe('H2'); // the page load does not take the focus
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 });
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Rewrite' }));
  }, 20000);

  it('after a rewrite, a check that still fails is listed as still open, with the Advanced editor, and not hidden as "nothing left"', async () => {
    const weak = check('A6', { label: 'Bullets start with a strong verb', fix: 'Some bullets open with a word that does not name an action you took (Communicated, Got).' });
    open({ scores: [score(60, failing), score(71, [weak])] });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    expect(await screen.findByText(/A few things are still open/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText(/Nothing is left to improve/)).not.toBeInTheDocument();
    const open_ = screen.getByRole('region', { name: 'Still open' });
    expect(within(open_).getByText('Bullets start with a strong verb')).toBeInTheDocument();
    expect(within(open_).getByText(/Communicated, Got/)).toBeInTheDocument();
    expect(within(open_).getByRole('link', { name: 'Open the Advanced editor' })).toHaveAttribute('href', '/canvas/advanced?go=experience');
  }, 30000);

  it('the second time, "Improve your job descriptions" asks only about the descriptions still open', async () => {
    const SECOND = '• Built the order portal for the retail client in six markets, managing a team of eight engineers.';
    const two: CV = {
      ...cv,
      content: { ...draft, experience: [
        { id: 'e1', title: 'Manager', company: 'Northwind', start: '2021-03', end: '', current: 'true', description: NOW },
        { id: 'e2', title: 'Lead', company: 'Harbor', start: '2018-01', end: '2021-02', description: '• Built it' },
      ] },
    };
    open({
      cv: two, scores: [score(60, failing), score(71, failing)],
      suggestions: (body) => {
        const b = body as { entry_id: string; text: string };
        return { status: 201, data: suggestion({ id: `s-${b.entry_id}`, entry_id: b.entry_id, original: b.text, suggested: b.entry_id === 'e1' ? PROPOSED : SECOND }) };
      },
    });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    await screen.findByText('Question 2 of 2', {}, { timeout: 6000 });
    await user.click(await screen.findByRole('button', { name: 'Skip' })); // the second is skipped
    const again = await screen.findByRole('button', { name: /Improve your job descriptions/ }, { timeout: 5000 });
    expect(again).toHaveTextContent('1 description:');                       // not 2: the applied one is not offered again
    await user.click(again);
    expect(await screen.findByText(/Lead at Harbor/, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.queryByText(/Manager at Northwind/)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Question /)).not.toBeInTheDocument();        // one left: no counter
  }, 40000);

  it('accepted rewrites are kept and saved even when a later description is skipped', async () => {
    const SECOND = '• Built the order portal for the retail client in six markets, managing a team of eight engineers.';
    const two: CV = {
      ...cv,
      content: { ...draft, experience: [
        { id: 'e1', title: 'Manager', company: 'Northwind', start: '2021-03', end: '', current: 'true', description: NOW },
        { id: 'e2', title: 'Lead', company: 'Harbor', start: '2018-01', end: '2021-02', description: '• Built it' },
      ] },
    };
    const calls = open({
      cv: two, scores: [score(60, failing), score(71, failing)],
      suggestions: (body) => {
        const b = body as { entry_id: string; text: string };
        return { status: 201, data: suggestion({ id: `s-${b.entry_id}`, entry_id: b.entry_id, original: b.text, suggested: b.entry_id === 'e1' ? PROPOSED : SECOND }) };
      },
    });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    await screen.findByText('Question 2 of 2', {}, { timeout: 6000 });
    await user.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByText(/What should we improve next\?|Where should we start to improve/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByTestId('preview-scroll')).toHaveTextContent('replatforming'); // the accepted one is on the CV
    expect(screen.getByTestId('preview-scroll')).not.toHaveTextContent('order portal'); // the skipped one is not
    await waitFor(() => {
      const saved = calls.filter((c) => c.method === 'patch' && c.url === '/api/cv').map((c) => JSON.stringify(c.data)).join('');
      expect(saved).toContain('replatforming');
    }, { timeout: 6000 });
  }, 40000);

  it('skipping a rewrite we said would not change the score settles it: not asked again, and no "up to +N" for it on the menu', async () => {
    open({ preview: { now: 74, after: 74 }, scores: [score(60, failing)] });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 });
    await waitFor(() => expect(screen.getByTestId('no-gain')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    await screen.findByText(/Nothing was changed/, {}, { timeout: 5000 });
    expect(screen.queryByRole('button', { name: /Improve your job descriptions/ })).not.toBeInTheDocument(); // nothing left to rewrite
    const still = screen.getByRole('region', { name: 'Still open' });                                       // said plainly instead
    expect(within(still).getByText('Check A6')).toBeInTheDocument();
  }, 30000);

  it('skipping a rewrite that would have gained points still brings it back', async () => {
    open({ scores: [score(60, failing)] });                                   // the default preview: 60 -> 70
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Skip' }, { timeout: 4000 }));
    expect(await screen.findByRole('button', { name: /Improve your job descriptions/ }, { timeout: 5000 })).toBeInTheDocument();
  }, 30000);

  it('Skip declines it, changes nothing and goes back to the options', async () => {
    const calls = open();
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Skip' }, { timeout: 4000 }));
    expect(await screen.findByText(/Nothing was changed/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === 'patch' && c.url === '/api/suggestions/s1')?.data).toEqual({ status: 'declined' });
    expect(screen.getByTestId('preview-scroll')).not.toHaveTextContent('replatforming');
  });

  it('a text that is already fine is skipped without a screen, and nothing is charged', async () => {
    open({ suggestions: () => ({ status: 201, data: suggestion({ changed: false, suggested: NOW }) }) });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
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

  it('a headline or a summary is one question in the same frame: no counter, the cost, a progress bar, and Skip', async () => {
    const noHeadline: CV = { ...cv, content: { ...draft, personal: { ...draft.personal, headline: '' } } };
    open({
      cv: noHeadline, scores: [score(60, [check('C4', { group: 'completeness', fix_kind: 'go_contact', max: 4 })])],
      suggestions: () => ({ status: 201, data: suggestion({ field: 'headline', entry_id: null, original: '', suggested: 'Delivery Manager · Retail' }) }),
    });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Write your headline/ }));
    await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 });
    expect(screen.queryByText(/^Question /)).not.toBeInTheDocument();
    expect(screen.getByText('1 credit, after you confirm')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Progress' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
  }, 20000);

  it('without a credit, the first AI step offers to buy credits', async () => {
    open({ suggestions: () => apiError(402, 'PAYMENT_REQUIRED', "You've used your free suggestion for this month.") });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    expect(await screen.findByRole('link', { name: /Buy 20 suggestion credits/ }, { timeout: 4000 })).toBeInTheDocument();
  });

  it('"add what is missing" opens the Advanced editor at that section', async () => {
    open();
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('link', { name: /More to check in the Advanced editor/ }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/canvas/advanced?go=experience');
  });

  it('a new CV starts the guide again: nothing stays "Done", and the score is the new CV\'s', async () => {
    const other: CV = {
      ...cv, id: 'cv2', title: 'Another CV',
      content: { ...draft, personal: { ...draft.personal, name: 'Someone Else' }, experience: [{ ...draft.experience[0], id: 'x1', description: '• Ran it' }] },
    };
    open({ scores: [score(60, failing), score(71, [failing[2]]), score(48, failing)], afterUpload: other });
    const user = userEvent.setup();
    await waitMenu();
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    expect(await screen.findByText(/What should we improve next\?/, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText('Done')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Upload new CV' }));
    const dialog = screen.getByRole('dialog', { name: 'Upload a new CV' });
    await user.upload(within(dialog).getByTestId('replace-cv-input'), new File(['%PDF-1.4'], 'new.pdf', { type: 'application/pdf' }));
    await user.click(within(dialog).getByRole('button', { name: 'Upload and replace' }));

    expect(await screen.findByText(/Where should we start to improve/, {}, { timeout: 8000 })).toHaveTextContent('Your ATS score is 48/100');
    expect(screen.queryByText('Done')).not.toBeInTheDocument();
    expect(screen.getByTestId('score-note')).toBeEmptyDOMElement(); // no "+N since you started" carried over
    expect(screen.getByRole('button', { name: /Improve your job descriptions/ })).toBeInTheDocument();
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
    await user.click(screen.getByRole('button', { name: /Improve your job descriptions/ }));
    await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));
    // the second screen is the second job
    expect(await screen.findByText('Question 2 of 2', {}, { timeout: 6000 })).toBeInTheDocument();
    expect(screen.getByText(/Lead at Harbor/)).toBeInTheDocument();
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
    const onlyRole: CV = { ...emptyRole, content: { ...emptyRole.content, skills: ['SQL', 'Excel', 'Jira', 'Scrum', 'Agile'], education: [{ id: 'd1', degree: 'BSc', school: 'X' }] } };
    const wanting = [check('A6'), check('C2', { group: 'completeness', fix_kind: 'go_skills', max: 5 }), check('C3', { group: 'completeness', fix_kind: 'go_education', max: 4 })];

    it('"Add what is missing" is a run of separate questions: skills and education free, then each empty role written from answers (1 credit)', async () => {
      const calls = open({ cv: emptyRole, scores: [score(50, wanting), score(62, [])] });
      const user = userEvent.setup();
      await waitMenu();
      const names = screen.getAllByRole('button').map((b) => b.textContent ?? '');
      expect(names.find((n) => /^(Add what is missing|Rewrite|Write|Shorten)/.test(n))).toMatch(/^Add what is missing/); // first option
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));

      // 1. skills (free)
      expect(screen.getByText('Question 1 of 3')).toBeInTheDocument();
      expect(screen.getByText('Free')).toBeInTheDocument();
      expect(screen.getByRole('progressbar', { name: 'Progress' })).toHaveAttribute('aria-valuenow', '0');
      expect(screen.getByRole('button', { name: 'Save and continue' })).toBeDisabled(); // nothing typed yet
      await user.type(screen.getByLabelText('Skills to add'), 'Excel, SQL');
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));

      // 2. education (free)
      expect(await screen.findByText('Question 2 of 3')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Your education' })).toHaveFocus();
      expect(screen.getByRole('progressbar', { name: 'Progress' })).toHaveAttribute('aria-valuenow', '1');
      await user.type(screen.getByLabelText('Degree'), 'BSc Computer Science');
      await user.type(screen.getByLabelText('School or university'), 'Pune University');
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));

      // 3. the role (1 credit, after the confirm)
      expect(await screen.findByText('Question 3 of 3')).toBeInTheDocument();
      expect(screen.getByText('1 credit, after you confirm')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Tell us about Manager at Northwind' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Write it for me' })).toBeDisabled();
      await user.type(screen.getByLabelText('What did you do in this role?'), 'Ran the delivery team');
      await user.type(screen.getByLabelText('Tools or methods you used'), 'Jira');
      await user.click(screen.getByRole('button', { name: 'Write it for me' }));
      expect(await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 })).toHaveTextContent('replatforming');
      expect(screen.getByText('Question 3 of 3')).toBeInTheDocument(); // the confirm screen keeps the same frame
      expect(calls.find((c) => c.url === '/api/suggestions/from-answers')?.data).toMatchObject({
        field: 'experience', entry_id: 'e1', did: 'Ran the delivery team', tools: 'Jira', numbers: '',
        context: { title: 'Manager', company: 'Northwind' },
      });
      expect(calls.some((c) => c.method === 'patch' && c.url.startsWith('/api/suggestions/'))).toBe(false); // nothing charged yet
      await user.click(screen.getByRole('button', { name: 'Apply (1 credit)' }));
      expect(await screen.findByText(/Done\. Your ATS score is 62\/100/, {}, { timeout: 5000 })).toBeInTheDocument();
      expect(screen.getByText(/It was 50 when you started this session/)).toBeInTheDocument();
      expect(screen.getByTestId('preview-scroll')).toHaveTextContent('replatforming');
      expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Pune University');
      expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Excel');
      expect(calls.find((c) => c.method === 'patch' && c.url === '/api/suggestions/s1')?.data).toEqual({ status: 'accepted' });
      const events = calls.filter((c) => c.url === '/api/events').map((c) => JSON.stringify(c.data));
      expect(events).toContain(JSON.stringify({ event: 'detail_fixed', option: 'skills', source: 'free' }));
      expect(events).toContain(JSON.stringify({ event: 'detail_fixed', option: 'education', source: 'free' }));
      expect(events).toContain(JSON.stringify({ event: 'guide_correction_applied', option: 'missing', source: 'answers' }));
    }, 40000);

    it('skills and education typed in "Add what is missing" are kept and saved when the role question is skipped', async () => {
      const calls = open({ cv: emptyRole, scores: [score(50, wanting), score(55, wanting)] });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      await user.type(screen.getByLabelText('Skills to add'), 'Excel, SQL');
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));
      await user.type(await screen.findByLabelText('Degree'), 'BSc Computer Science');
      await user.type(screen.getByLabelText('School or university'), 'Pune University');
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));
      await user.click(await screen.findByRole('button', { name: 'Skip' })); // the role
      await user.click(await screen.findByRole('button', { name: 'Back to options' }));
      expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Excel');
      expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Pune University');
      await waitFor(() => {
        const saved = calls.filter((c) => c.method === 'patch' && c.url === '/api/cv').map((c) => JSON.stringify(c.data)).join('');
        expect(saved).toContain('Excel');
        expect(saved).toContain('Pune University');
      }, { timeout: 6000 });
    }, 40000);

    it('alerts, and still allows applying, when the text has names or numbers the answers lack', async () => {
      open({ cv: onlyRole, scores: [score(50, [check('A6')])], answers: () => ({ status: 201, data: suggestion({ original: '', missing_details: ['Tableau', '40'] }) }) });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      await user.type(screen.getByLabelText('What did you do in this role?'), 'Ran the team');
      await user.click(screen.getByRole('button', { name: 'Write it for me' }));
      expect(await screen.findByRole('note', {}, { timeout: 4000 })).toHaveTextContent('Tableau, 40 are not in what you told us');
      expect(screen.getByRole('button', { name: 'Apply (1 credit)' })).toBeEnabled();
    }, 20000);

    it('"Change my answers" goes back to the questions with the answers kept', async () => {
      open({ cv: onlyRole, scores: [score(50, [check('A6')])] });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      await user.type(screen.getByLabelText('What did you do in this role?'), 'Ran the team');
      await user.click(screen.getByRole('button', { name: 'Write it for me' }));
      await user.click(await screen.findByRole('button', { name: 'Change my answers' }, { timeout: 4000 }));
      expect(screen.getByLabelText('What did you do in this role?')).toHaveValue('Ran the team');
    }, 20000);

    it('with 3 of 5 skills the question asks for more (with a live count) and never sends the user to the Advanced editor', async () => {
      const three: CV = { ...emptyRole, content: { ...emptyRole.content, skills: ['SQL', 'Excel', 'Jira'], education: [{ id: 'd1', degree: 'BSc', school: 'X' }], experience: [{ ...(emptyRole.content as typeof draft).experience[0], description: '• Led 5 teams' }] } };
      const wantMore = [check('C2', { group: 'completeness', fix_kind: 'go_skills', max: 6, points: 3.6 })];
      open({ cv: three, scores: [score(50, wantMore), score(56, [])] });
      const user = userEvent.setup();
      await waitMenu();
      expect(screen.queryByRole('link', { name: /More to check in the Advanced editor/ })).not.toBeInTheDocument(); // not a link to the editor
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      expect(screen.getByText(/You have 3 listed; five or more count fully, so add 2 more/)).toBeInTheDocument();
      await user.type(screen.getByLabelText('Skills to add'), 'Scrum');
      expect(screen.getByTestId('skill-count')).toHaveTextContent('4 of 5: add 1 more for full points.');
      await user.type(screen.getByLabelText('Skills to add'), ', Agile');
      expect(screen.getByTestId('skill-count')).toHaveTextContent('5 skills: full points.');
    }, 30000);

    it('a single question has no counter, but the same frame; skipping it changes nothing and charges nothing', async () => {
      const skillsOnly: CV = { ...emptyRole, content: { ...emptyRole.content, education: [{ id: 'd1', degree: 'BSc', school: 'X' }], experience: [{ ...(emptyRole.content as typeof draft).experience[0], description: '• Led it' }] } };
      const calls = open({ cv: skillsOnly, scores: [score(50, [wanting[1]])] });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      expect(screen.queryByText(/^Question /)).not.toBeInTheDocument();          // one question: no "1 of 1"
      expect(screen.getByRole('progressbar', { name: 'Progress' })).toBeInTheDocument();
      expect(screen.getByText('Free')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Skip' }));
      expect(await screen.findByRole('heading', { name: 'Nothing was changed' })).toBeInTheDocument();
      expect(calls.some((c) => c.url.startsWith('/api/suggestions') && c.method === 'patch')).toBe(false);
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
      expect(calls.some((c) => c.url.startsWith('/api/suggestions') && c.url !== '/api/suggestions/weak-bullets')).toBe(false);
      expect(calls.find((c) => c.url === '/api/events' && JSON.stringify(c.data).includes('detail_fixed'))?.data).toEqual({
        event: 'detail_fixed', option: 'role', source: 'free',
      });
    }, 20000);
  });

  describe('stage 9: the details only you know', () => {
    const BULLETS = '• Led the replatforming programme for a retail client across four markets, working with delivery teams daily\n• Reduced the time needed to onboard new stores by redesigning the checklist and the handover steps';
    const detailsCv: CV = {
      ...cv,
      content: {
        ...draft,
        personal: { ...emptyDraft().personal, name: 'Anita Rao', headline: 'Delivery Manager', email: 'a@b.co' },
        experience: [{ id: 'e1', title: 'Manager', company: 'Northwind', start: '', end: '', current: '', description: BULLETS }],
      },
    };
    const wanting = [
      check('A3', { group: 'searchability', fix_kind: 'go_contact', max: 11 }),
      check('A5', { group: 'searchability', fix_kind: 'go_experience', max: 9 }),
      check('A7', { group: 'writing', fix_kind: 'go_experience', max: 6 }),
    ];
    const WITH_NUMBERS = BULLETS.replace('delivery teams daily', '14 engineers daily');

    it('asks short questions: contact and dates are free, numbers are written by the AI and charged only when applied', async () => {
      const calls = open({
        cv: detailsCv, scores: [score(50, wanting), score(62, [])],
        facts: () => ({ status: 201, data: suggestion({ original: BULLETS, suggested: WITH_NUMBERS, missing_details: [] }) }),
      });
      const user = userEvent.setup();
      await waitMenu();
      const option = screen.getByRole('button', { name: /Add the details only you know/ });
      expect(option).toHaveTextContent('3 short questions: contact details, jobs and dates, numbers for your achievements.');
      expect(option).toHaveTextContent('up to +26');
      await user.click(option);

      // 1. contact (free): only what is missing
      expect(screen.getByText('Question 1 of 3')).toBeInTheDocument();
      expect(screen.getByText('up to +11')).toBeInTheDocument(); // what this question could add (the points of "Contact details complete")
      expect(screen.queryByLabelText('Full name')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save and continue' })).toBeDisabled();
      await user.type(screen.getByLabelText('Phone'), '12');
      expect(await screen.findByRole('alert')).toHaveTextContent('at least 7 digits');
      await user.clear(screen.getByLabelText('Phone'));
      await user.type(screen.getByLabelText('Phone'), '+91 98765 43210');
      await user.type(screen.getByLabelText('Location'), 'Pune, India');
      await user.type(screen.getByLabelText('LinkedIn or portfolio link'), 'linkedin.com/in/anita');
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));

      // 2. dates (free)
      expect(await screen.findByRole('heading', { name: 'Dates for Manager at Northwind' })).toBeInTheDocument();
      expect(screen.getByText('up to +9')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Dates for Manager at Northwind' })).toHaveFocus(); // the screen reader hears the new question
      await user.selectOptions(screen.getByLabelText('Start date year'), '2019');
      await user.selectOptions(screen.getByLabelText('Start date month'), '03');
      await user.click(screen.getByLabelText('I still work here'));
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));

      // 3. numbers (1 credit, after the confirm)
      expect(await screen.findByRole('heading', { name: 'Add numbers to Manager at Northwind' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Show me the result' })).toBeDisabled();
      await user.type(screen.getAllByLabelText('Any numbers for this bullet?')[0], '14 engineers');
      await user.click(screen.getByRole('button', { name: 'Show me the result' }));
      expect(await screen.findByRole('region', { name: 'Proposed' }, { timeout: 4000 })).toHaveTextContent('14 engineers');
      expect(calls.find((c) => c.url === '/api/suggestions/add-facts')?.data).toMatchObject({
        field: 'experience', entry_id: 'e1', text: BULLETS, facts: [{ bullet: 1, text: '14 engineers' }],
      });
      expect(calls.some((c) => c.method === 'patch' && c.url.startsWith('/api/suggestions/'))).toBe(false); // nothing charged yet
      await user.click(screen.getByRole('button', { name: 'Apply (1 credit)' }));

      expect(await screen.findByText(/Done\. Your ATS score is 62\/100/, {}, { timeout: 5000 })).toBeInTheDocument();
      expect(screen.getByText(/It was 50 when you started this session/)).toBeInTheDocument();
      expect(calls.find((c) => c.method === 'patch' && c.url === '/api/suggestions/s1')?.data).toEqual({ status: 'accepted' });
      const saved = calls.filter((c) => c.method === 'patch' && c.url === '/api/cv').map((c) => JSON.stringify(c.data)).join('');
      expect(saved).toContain('+91 98765 43210');
      expect(saved).toContain('https://linkedin.com/in/anita'); // https:// added, filed as LinkedIn
      expect(saved).toContain('"start":"2019-03"');
      const events = calls.filter((c) => c.url === '/api/events').map((c) => JSON.stringify(c.data));
      expect(events).toContain(JSON.stringify({ event: 'guide_option_chosen', option: 'details' }));
      expect(events).toContain(JSON.stringify({ event: 'detail_fixed', option: 'contact', source: 'free' }));
      expect(events).toContain(JSON.stringify({ event: 'detail_fixed', option: 'dates', source: 'free' }));
      expect(events).toContain(JSON.stringify({ event: 'guide_correction_applied', option: 'details', source: 'facts' }));
      await user.click(screen.getByRole('button', { name: 'Back to options' }));
      // nothing is left to ask, so the option is gone; it is not kept as a stale "Done"
      await waitFor(() => expect(screen.queryByRole('button', { name: /Add the details only you know/ })).not.toBeInTheDocument());
    }, 40000);

    it('every question can be skipped, nothing is changed or charged, and the numbers step needs a real number', async () => {
      const calls = open({ cv: detailsCv, scores: [score(50, wanting)] });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add the details only you know/ }));
      await user.click(screen.getByRole('button', { name: 'Skip' })); // contact
      await user.click(screen.getByRole('button', { name: 'Skip' })); // dates
      await user.type(screen.getAllByLabelText('Any numbers for this bullet?')[0], 'a lot');
      expect(screen.getByRole('button', { name: 'Show me the result' })).toBeDisabled(); // words are not a number
      await user.click(screen.getByRole('button', { name: 'Skip' }));
      expect(await screen.findByRole('heading', { name: 'Nothing was changed' })).toBeInTheDocument();
      expect(screen.getByText('Skipped: contact details')).toBeInTheDocument();
      expect(calls.some((c) => c.url === '/api/suggestions/add-facts')).toBe(false);
      expect(calls.some((c) => c.method === 'patch' && c.url.startsWith('/api/suggestions/'))).toBe(false);
    }, 30000);

    it('an alert names a number the user did not type, and the result can still be applied or the answers changed', async () => {
      const numbersOnly: CV = {
        ...detailsCv,
        content: {
          ...(detailsCv.content as typeof draft),
          personal: { ...emptyDraft().personal, name: 'Anita Rao', headline: 'Delivery Manager', email: 'a@b.co', phone: '1234567', location: 'Pune', linkedin: 'https://in/a' },
          experience: [{ id: 'e1', title: 'Manager', company: 'Northwind', start: '2020-01', end: '', current: 'true', description: BULLETS }],
        },
      };
      open({
        cv: numbersOnly, scores: [score(50, [wanting[2]])],
        facts: () => ({ status: 201, data: suggestion({ original: BULLETS, suggested: WITH_NUMBERS, missing_details: ['99'] }) }),
      });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add the details only you know/ }));
      await user.type(screen.getAllByLabelText('Any numbers for this bullet?')[0], '14 engineers');
      await user.click(screen.getByRole('button', { name: 'Show me the result' }));
      expect(await screen.findByRole('note', {}, { timeout: 4000 })).toHaveTextContent('99 is not in what you typed');
      expect(screen.getByRole('button', { name: 'Apply (1 credit)' })).toBeEnabled();
      await user.click(screen.getByRole('button', { name: 'Change my answers' }));
      expect(screen.getAllByLabelText('Any numbers for this bullet?')[0]).toHaveValue('14 engineers');
    }, 30000);

    it('a stale "Done" kept from an earlier CV cannot hide the questions: they come from what is in the CV now', async () => {
      sessionStorage.setItem('cvsmith-guide-done:cv1', JSON.stringify([
        { id: 'details', title: 'Add the details only you know' }, { id: 'missing', title: 'Add what is missing' },
      ]));
      open({ cv: detailsCv, scores: [score(50, wanting)] });
      await waitMenu();
      expect(screen.getByRole('button', { name: /Add the details only you know/ })).toBeInTheDocument();
      expect(screen.queryByText('Done')).not.toBeInTheDocument();
    }, 20000);

    it('a question that was skipped is not marked Done: the session is still offered, with only what is left', async () => {
      open({ cv: detailsCv, scores: [score(50, wanting), score(55, wanting)] });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add the details only you know/ }));
      await user.type(screen.getByLabelText('Phone'), '+91 98765 43210');
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));
      await user.click(screen.getByRole('button', { name: 'Skip' })); // dates
      await user.click(screen.getByRole('button', { name: 'Skip' })); // numbers
      await user.click(await screen.findByRole('button', { name: 'Back to options' }));
      expect(await screen.findByText(/The questions you skipped are still offered/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Add the details only you know/ })).toBeInTheDocument();
      expect(screen.queryByText('Done')).not.toBeInTheDocument();
    }, 40000);

    it('what the user accepted in a session is kept and saved even when a later question is skipped', async () => {
      const calls = open({ cv: detailsCv, scores: [score(50, wanting), score(55, wanting)] });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add the details only you know/ }));
      await user.type(screen.getByLabelText('Phone'), '+91 98765 43210');
      await user.type(screen.getByLabelText('Location'), 'Pune, India');
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));
      await user.selectOptions(await screen.findByLabelText('Start date year'), '2019');
      await user.click(screen.getByLabelText('I still work here'));
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));
      await user.click(await screen.findByRole('button', { name: 'Skip' })); // numbers
      await user.click(await screen.findByRole('button', { name: 'Back to options' }));
      expect(screen.getByTestId('preview-scroll')).toHaveTextContent('+91 98765 43210'); // on the CV on screen
      expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Pune, India');
      await waitFor(() => {
        const saved = calls.filter((c) => c.method === 'patch' && c.url === '/api/cv').map((c) => JSON.stringify(c.data)).join('');
        expect(saved).toContain('+91 98765 43210');
        expect(saved).toContain('"start":"2019"');
      }, { timeout: 6000 });
    }, 40000);

    it('shows the date styles question with an Undo when the dates are all shown as years', async () => {
      const mixed: CV = {
        ...cv,
        content: {
          ...draft,
          personal: { ...emptyDraft().personal, name: 'Anita Rao', headline: 'Delivery Manager', email: 'a@b.co', phone: '1234567', location: 'Pune', linkedin: 'https://in/a' },
          experience: [
            { id: 'e1', title: 'Manager', company: 'Northwind', start: '2020-01', end: '2022-01', current: '', description: '• Led 5 teams' },
            { id: 'e2', title: 'Lead', company: 'Harbor', start: '2016', end: '2019', current: '', description: '• Ran 3 sites' },
          ],
        },
      };
      const calls = open({ cv: mixed, scores: [score(50, [wanting[1]])] });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add the details only you know/ }));
      expect(screen.getByRole('heading', { name: 'One style for your dates' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Show years only everywhere' }));
      expect(await screen.findByRole('status')).toHaveTextContent('Every date now shows the year only.');
      await user.click(screen.getByRole('button', { name: 'Undo' }));
      expect(screen.getByRole('heading', { name: 'One style for your dates' })).toBeInTheDocument(); // back to the question
      await user.click(screen.getByRole('button', { name: 'Show years only everywhere' }));
      await user.click(screen.getByRole('button', { name: 'Continue' }));
      expect(await screen.findByText(/Done\./, {}, { timeout: 4000 })).toBeInTheDocument();
      await waitFor(() => expect(calls.some((c) => c.method === 'patch' && c.url === '/api/cv' && JSON.stringify(c.data).includes('"start":"2020"'))).toBe(true), { timeout: 5000 });
    }, 30000);
  });

  describe('spelling', () => {
    const noSkills: CV = { ...cv, content: { ...draft, skills: [], education: [{ id: 'd1', degree: 'BSc', school: 'X' }], experience: [{ id: 'e1', title: 'Manager', company: 'Northwind', start: '2021-03', end: '', current: 'true', description: '• Recieved the award for the replatforming programme' }] } };
    const wantSkills = [check('C2', { group: 'completeness', fix_kind: 'go_skills', max: 6 })];

    it('before a typed answer is saved, a typo is shown as "Did you mean?" and the user chooses Fix or Keep as typed', async () => {
      const calls = open({
        cv: noSkills, scores: [score(50, wantSkills)],
        spelling: (items) => items.filter((i) => i.text.includes('Managment')).map((i) => ({ id: i.id, wrong: 'Managment', right: 'Management' })),
      });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      await user.type(screen.getByLabelText('Skills to add'), 'Project Managment, Scrum');
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));
      expect(await screen.findByRole('heading', { name: 'Did you mean?' })).toBeInTheDocument();
      expect(screen.getByText('Managment')).toBeInTheDocument();
      expect(calls.some((c) => c.method === 'patch' && c.url === '/api/cv' && JSON.stringify(c.data).includes('Managment'))).toBe(false); // nothing saved yet
      expect(screen.getByRole('radio', { name: 'Fix to Management' })).toHaveAttribute('aria-checked', 'true');
      await user.click(screen.getByRole('button', { name: 'Save with these choices' }));
      await waitFor(() => expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Project Management'), { timeout: 5000 });
      expect(screen.getByTestId('preview-scroll')).not.toHaveTextContent('Managment');
    }, 30000);

    it('"Keep as typed" saves what the user wrote, and a spelling check that fails never stops the save', async () => {
      open({ cv: noSkills, scores: [score(50, wantSkills)], spelling: (items) => items.map((i) => ({ id: i.id, wrong: 'Managment', right: 'Management' })) });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(screen.getByRole('button', { name: /Add what is missing/ }));
      await user.type(screen.getByLabelText('Skills to add'), 'Managment');
      await user.click(screen.getByRole('button', { name: 'Save and continue' }));
      await user.click(await screen.findByRole('radio', { name: 'Keep as typed' }));
      await user.click(screen.getByRole('button', { name: 'Save with these choices' }));
      await waitFor(() => expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Managment'), { timeout: 5000 });
    }, 30000);

    it('"Check spelling" looks through the whole CV and asks about each typo, one question at a time', async () => {
      open({
        cv: noSkills, scores: [score(50, [])],
        spelling: (items) => items.filter((i) => i.text.includes('Recieved')).map((i) => ({ id: i.id, wrong: 'Recieved', right: 'Received' })),
      });
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /Check spelling/ }, { timeout: 4000 }));
      expect(await screen.findByRole('heading', { name: 'Did you mean “Received”?' }, { timeout: 4000 })).toBeInTheDocument();
      expect(screen.getByText('Description of Manager at Northwind')).toBeInTheDocument();
      expect(screen.getByText('Free')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Fix to Received' }));
      expect(await screen.findByRole('heading', { name: 'Done. 1 fixed' })).toBeInTheDocument();
      expect(screen.getByTestId('preview-scroll')).toHaveTextContent('Received the award');
      await user.click(screen.getByRole('button', { name: 'Back to options' }));
      expect(screen.getByRole('button', { name: /Check spelling/ })).toBeInTheDocument(); // can be run again
    }, 30000);

    it('a word kept as typed is not asked about again the next time', async () => {
      open({
        cv: noSkills, scores: [score(50, [])],
        spelling: (items) => items.filter((i) => i.text.includes('Recieved')).map((i) => ({ id: i.id, wrong: 'Recieved', right: 'Received' })),
      });
      sessionStorage.removeItem('cvsmith-guide-kept');
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /Check spelling/ }, { timeout: 4000 }));
      await user.click(await screen.findByRole('button', { name: 'Keep as typed' }, { timeout: 4000 }));
      await user.click(await screen.findByRole('button', { name: 'Back to options' }));
      await user.click(screen.getByRole('button', { name: /Check spelling/ }));
      expect(await screen.findByRole('heading', { name: 'No spelling mistakes found' }, { timeout: 4000 })).toBeInTheDocument();
    }, 30000);

    it('says it could not check, instead of "no mistakes", when the spelling service does not answer', async () => {
      open({ cv: noSkills, scores: [score(50, [])] });
      // the mock answers every /api/spelling/check; make this one fail by replacing the transport for that URL
      const { api } = await import('../../services/api');
      const adapter = api.defaults.adapter as (c: unknown) => Promise<unknown>;
      api.defaults.adapter = (async (config: { url?: string }) => {
        if (config.url === '/api/spelling/check') {
          const { AxiosError } = await import('axios');
          throw new AxiosError('down', '503', config as never, null, { status: 503, data: {}, statusText: '', headers: {}, config: config as never });
        }
        return adapter(config);
      }) as never;
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /Check spelling/ }, { timeout: 4000 }));
      expect(await screen.findByRole('heading', { name: 'We could not check the spelling' }, { timeout: 4000 })).toBeInTheDocument();
      expect(screen.queryByText('No spelling mistakes found')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    }, 30000);

    it('says so when there is nothing to fix', async () => {
      open({ cv: noSkills, scores: [score(50, [])] });
      const user = userEvent.setup();
      await user.click(await screen.findByRole('button', { name: /Check spelling/ }, { timeout: 4000 }));
      expect(await screen.findByRole('heading', { name: 'No spelling mistakes found' }, { timeout: 4000 })).toBeInTheDocument();
    }, 20000);
  });

  describe('the bullets that still need work (after the description is dealt with)', () => {
    const KEEP = 'Led a team of five engineers to cut costs by twenty percent across three product lines in the region.';
    const D = `• Drive monthly audits.\n• ${KEEP}`;
    const bulletCv: CV = { ...cv, content: { ...draft, experience: [{ ...draft.experience[0], description: D }] } };
    const weak = [{ field: 'experience', entry_id: 'e1', text: 'Drive monthly audits.', kinds: ['short'], reasons: ['Only 3 words. Bullets work best at 15 to 30 words.'] }];
    const BETTER = 'Led monthly audits across the back-office team, checking every release against the sign-off rules before deployment.';
    const bulletSuggestion = (over = {}) => ({ status: 201, data: suggestion({ id: 's2', original: 'Drive monthly audits.', suggested: BETTER, ...over }) });
    const settledDescription = () => sessionStorage.setItem('cvsmith-guide-rewritten:cv1', JSON.stringify({ 'rewrite:e1': hashText(D) }));
    const improve = () => screen.findByRole('button', { name: /Improve your job descriptions/ });

    it('is one option with the descriptions: after a settled description its bullets are asked, one at a time, 1 credit each', async () => {
      settledDescription();
      const calls = open({ cv: bulletCv, weak, suggestions: () => bulletSuggestion() });
      const user = userEvent.setup();
      await waitMenu();
      const option = await improve();
      expect(option).toHaveTextContent('1 bullet still need');
      expect(screen.queryByRole('region', { name: 'Still open' })).not.toBeInTheDocument();
      await user.click(option);
      expect(await screen.findByRole('heading', { name: 'Improve a bullet' }, { timeout: 4000 })).toBeInTheDocument();
      expect(screen.getByText('Only 3 words. Bullets work best at 15 to 30 words.')).toBeInTheDocument();
      expect(screen.getByRole('textbox')).toHaveValue(BETTER);                       // our suggestion, to edit
      expect(screen.getByText('1 credit, after you confirm')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Apply (1 credit)' }));
      await waitFor(() => expect(calls.find((c) => c.method === 'patch' && c.url === '/api/suggestions/s2')?.data).toEqual({ status: 'accepted' }), { timeout: 5000 });
      const preview = screen.getByTestId('preview-scroll');
      expect(preview).toHaveTextContent('Led monthly audits');
      expect(preview).toHaveTextContent('Led a team of five engineers');             // the other bullet is untouched
      expect(preview).not.toHaveTextContent('Drive monthly audits');
    }, 30000);

    it('what the user edits in the box is what is saved', async () => {
      settledDescription();
      open({ cv: bulletCv, weak, suggestions: () => bulletSuggestion() });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(await improve());
      const box = await screen.findByRole('textbox', {}, { timeout: 4000 });
      await user.clear(box);
      await user.type(box, 'Led monthly audits of the release process and cut late sign-offs by a third across the team.');
      await user.click(screen.getByRole('button', { name: 'Apply (1 credit)' }));
      await waitFor(() => expect(screen.getByTestId('preview-scroll')).toHaveTextContent('cut late sign-offs by a third'), { timeout: 5000 });
    }, 30000);

    it('a bullet we cannot improve is not shown at all: the question is skipped, not asked again, and the option goes away', async () => {
      settledDescription();
      const calls = open({ cv: bulletCv, weak, suggestions: () => bulletSuggestion({ changed: false, suggested: 'Drive monthly audits.' }) });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(await improve());
      expect(await screen.findByText(/facts only you know, so we have nothing to suggest/, {}, { timeout: 4000 })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Improve a bullet' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Improve your job descriptions/ })).not.toBeInTheDocument(); // nothing left to improve
      expect(calls.some((c) => c.method === 'patch' && c.url.startsWith('/api/suggestions/'))).toBe(false);  // no credit
    }, 30000);

    it('asks the server to fix exactly why the bullet was listed, and shows the suggestion without the bullet mark', async () => {
      settledDescription();
      const calls = open({ cv: bulletCv, weak, suggestions: () => bulletSuggestion({ suggested: `• ${BETTER}` }) });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(await improve());
      expect(await screen.findByRole('textbox', {}, { timeout: 4000 })).toHaveValue(BETTER);   // no leading bullet in the box
      const asked = calls.find((c) => c.method === 'post' && c.url === '/api/suggestions' && (c.data as { text?: string }).text === 'Drive monthly audits.');
      expect((asked?.data as { fix: string[] }).fix).toEqual(['short']);
    }, 30000);

    it('says so when applying would not change the score on its own', async () => {
      settledDescription();
      open({ cv: bulletCv, weak, preview: { now: 62, after: 62 }, suggestions: () => bulletSuggestion() });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(await improve());
      expect(await screen.findByTestId('no-gain', {}, { timeout: 4000 })).toHaveTextContent('does not change your score on its own');
    }, 30000);

    it('a skipped bullet comes back: it stays in the option, and there is no Advanced editor link for it', async () => {
      settledDescription();
      open({ cv: bulletCv, weak, suggestions: () => bulletSuggestion() });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(await improve());
      await user.click(await screen.findByRole('button', { name: 'Skip' }, { timeout: 4000 }));
      expect(await screen.findByText('Nothing was changed.')).toBeInTheDocument();
      expect(await improve()).toHaveTextContent('1 bullet still need');
      expect(screen.queryByRole('link', { name: 'Open the Advanced editor' })).not.toBeInTheDocument();
    }, 30000);

    it('after a description is applied, that job\'s bullets come next', async () => {
      const calls = open({
        cv: bulletCv,
        weak,
        suggestions: (body) => ((body as { text: string }).text === 'Drive monthly audits.'
          ? bulletSuggestion()
          : { status: 201, data: suggestion({ original: D, suggested: D }) }),
      });
      const user = userEvent.setup();
      await waitMenu();
      await user.click(await improve());
      await user.click(await screen.findByRole('button', { name: 'Apply (1 credit)' }, { timeout: 4000 }));   // the description
      expect(await screen.findByRole('heading', { name: 'Improve a bullet' }, { timeout: 6000 })).toBeInTheDocument();
      expect(screen.getByText(/Question 2 of 2/)).toBeInTheDocument();
      expect(calls.some((c) => c.method === 'get' && c.url === '/api/suggestions/weak-bullets')).toBe(true);
    }, 30000);
  });

  describe('while the score is still being worked out', () => {
    it('says so and already offers what does not need the score; the rest comes with the score', async () => {
      let release = () => {};
      open({ scoreGate: new Promise<void>((r) => { release = r; }), cv: { ...cv, parsing_status: 'complete', content: { ...draft, skills: [] } } });
      const user = userEvent.setup();
      expect(await screen.findByRole('heading', { name: /We are working out your ATS score/ })).toBeInTheDocument();
      expect(screen.getByText('Working out your score…')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Add what is missing/ })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Check spelling/ })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Improve your job descriptions/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/Nothing is left/)).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Add what is missing/ })); // opens without a score
      expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument();
      release();
      await waitFor(() => expect(screen.getByTestId('guided-score')).toHaveTextContent('60'));
      expect(screen.getByRole('button', { name: 'Skip' })).toBeInTheDocument(); // the question stays open
    });

    it('the job descriptions are offered once the score is there', async () => {
      let release = () => {};
      open({ scoreGate: new Promise<void>((r) => { release = r; }), cv: { ...cv, parsing_status: 'complete' } });
      await screen.findByRole('heading', { name: /We are working out your ATS score/ });
      release();
      expect(await waitMenu()).toHaveTextContent('Your ATS score is 60/100');
      expect(screen.getByRole('button', { name: /Improve your job descriptions/ })).toBeInTheDocument();
    });

    it('a page with no CV yet does not wait for a score', async () => {
      open({ scoreGate: new Promise(() => {}), cv: { ...cv, content: null } });
      expect(await screen.findByText(/No CV uploaded yet/)).toBeInTheDocument();
      expect(screen.queryByText(/working out your/i)).not.toBeInTheDocument();
    });
  });
});
