import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AtsScoreCard } from './AtsScoreCard';
import { apiError, mockHttp } from '../../test/mockHttp';
import type { AtsCheck, AtsScore } from '../../types';

const check = (over: Partial<AtsCheck>): AtsCheck => ({
  id: 'A3',
  label: 'Contact details complete',
  passed: false,
  points: 7,
  max: 11,
  fix: 'Add your phone.',
  group: 'searchability',
  fix_kind: 'go_contact',
  ...over,
});

const score = (n: number, text = ''): AtsScore => ({
  score: n,
  framework: 'ats-framework-v2',
  first_fix: text ? { check_id: 'A6', text, points: 6 } : null,
  checks: [
    check({}),
    check({ id: 'A5', label: 'Consistent dates', points: 4, max: 9, fix: 'Use one date format throughout.', fix_kind: 'dates_format' }),
    check({ id: 'A2', label: 'Standard section headings', passed: true, points: 12, max: 12, fix: null, fix_kind: null }),
    check({ id: 'A6', label: 'Bullets start with a strong verb', points: 5, max: 10, fix: 'Start more bullets with an action verb.', group: 'writing', fix_kind: 'improve_wording' }),
  ],
  groups: [
    { key: 'searchability', label: 'Searchability', points: 23, max: 32, percent: 72, issues: 2 },
    { key: 'writing', label: 'Writing', points: 5, max: 10, percent: 50, issues: 1 },
  ],
});

const pair = (after: AtsScore, before: AtsScore | null = null) => ({ status: 200, data: { before, after } });

/** The panel starts closed: one click on its line opens it. */
const openPanel = async () => {
  const line = await screen.findByRole('button', { name: /^ATS score/ });
  await userEvent.click(line);
  return line;
};

describe('ATS score panel on the Canvas', () => {
  it('starts closed: one line with the score and the number of issues, and nothing else', async () => {
    mockHttp(() => pair(score(78), score(61)));
    render(<AtsScoreCard ready />);
    const line = await screen.findByRole('button', { name: /^ATS score/ });
    expect(line).toHaveTextContent('ATS score 78/100');
    expect(line).toHaveTextContent('3 issues to fix');
    expect(line).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('ats-after')).toHaveTextContent('78');
    expect(screen.queryByRole('img', { name: 'ATS score 78 out of 100' })).not.toBeInTheDocument(); // no ring until opened
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('ats-before')).not.toBeInTheDocument();
  });

  it('opens on a click, with the ring and the score before the edits, and closes on a second click', async () => {
    mockHttp(() => pair(score(78), score(61)));
    render(<AtsScoreCard ready />);
    const line = await openPanel();
    expect(line).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('img', { name: 'ATS score 78 out of 100' })).toBeInTheDocument();
    expect(screen.getByTestId('ats-before')).toHaveTextContent('61');
    await userEvent.click(line);
    expect(screen.queryByRole('img', { name: 'ATS score 78 out of 100' })).not.toBeInTheDocument();
  });

  it('after suggestions are accepted, "before" is the score just before them, not the uploaded file\'s', async () => {
    let n = 0;
    mockHttp(() => pair(score(n++ === 0 ? 78 : 88), score(61)));
    const { rerender } = render(<AtsScoreCard ready savedCount={0} suggestionsRound={0} />);
    await openPanel();
    expect(screen.getByTestId('ats-before')).toHaveTextContent('61'); // the upload
    rerender(<AtsScoreCard ready savedCount={0} suggestionsRound={1} />);
    expect(screen.getByTestId('ats-before')).toHaveTextContent('78'); // the score when they were accepted
    expect(screen.getByText(/Before the suggestions/)).toBeInTheDocument();
    rerender(<AtsScoreCard ready savedCount={1} suggestionsRound={1} />);
    await vi.waitFor(() => expect(screen.getByTestId('ats-after')).toHaveTextContent('88'), { timeout: 4000 });
    expect(screen.getByTestId('ats-before')).toHaveTextContent('78'); // still the score before the suggestions
  });

  it('shows no "before" when there was no upload', async () => {
    mockHttp(() => pair(score(70)));
    render(<AtsScoreCard ready />);
    await openPanel();
    expect(screen.queryByTestId('ats-before')).not.toBeInTheDocument();
  });

  it('asks nothing before the CV is ready', () => {
    const calls = mockHttp(() => pair(score(70)));
    const { container } = render(<AtsScoreCard ready={false} />);
    expect(container).toBeEmptyDOMElement();
    expect(calls).toHaveLength(0);
  });

  it('opened, lists every failing check under its bar with the points it adds and what to change', async () => {
    mockHttp(() => pair(score(70)));
    render(<AtsScoreCard ready />);
    await openPanel();
    expect(screen.getByRole('progressbar', { name: 'Searchability' })).toHaveAttribute('aria-valuenow', '72');
    expect(screen.getByRole('progressbar', { name: 'Writing' })).toHaveAttribute('aria-valuenow', '50');
    const list = screen.getByRole('list', { name: 'Searchability issues' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2); // passing checks are not listed
    expect(within(list).getByLabelText('4 points to gain')).toBeInTheDocument(); // 11 - 7
    expect(within(list).getByText('+4')).toBeInTheDocument();
    expect(within(list).getByText('Add your phone.')).toBeInTheDocument();
    expect(within(list).getByText('Use one date format throughout.')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Writing issues' })).getByText('Start more bullets with an action verb.')).toBeInTheDocument();
    // the groups are not collapsed one by one any more
    expect(screen.queryByRole('button', { name: /issues to fix in/ })).not.toBeInTheDocument();
  });

  it('ends with the recommended first fix', async () => {
    mockHttp(() => pair(score(70, 'Start more bullets with an action verb.')));
    render(<AtsScoreCard ready />);
    await openPanel();
    expect(screen.getByText(/Recommended first fix:/).closest('p')).toHaveTextContent('Start more bullets with an action verb. (+6)');
  });

  it('says "All good" for a group with no issues', async () => {
    const s = score(90);
    s.groups = s.groups?.map((g) => (g.key === 'writing' ? { ...g, issues: 0, percent: 100 } : g));
    mockHttp(() => pair(s));
    render(<AtsScoreCard ready />);
    await openPanel();
    expect(screen.getByText('All good')).toBeInTheDocument();
  });

  it('puts the button for a failing check under it, and nothing under a check with no fix_kind', async () => {
    mockHttp(() => pair(score(70)));
    render(<AtsScoreCard ready renderFix={(c) => (c.fix_kind ? <button type="button">Fix {c.id}</button> : null)} />);
    await openPanel();
    expect(screen.getByRole('button', { name: 'Fix A3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fix A5' })).toBeInTheDocument();
  });

  it('offers "Fix all" only when there is an automatic fix, and runs it; the panel stays open', async () => {
    mockHttp(() => pair(score(70)));
    const onFixAll = vi.fn();
    render(<AtsScoreCard ready onFixAll={onFixAll} />);
    const line = await openPanel();
    await userEvent.click(await screen.findByRole('button', { name: 'Fix all' }));
    expect(onFixAll).toHaveBeenCalledTimes(1);
    expect(line).toHaveAttribute('aria-expanded', 'true');
  });

  it('has no "Fix all" when nothing can be fixed automatically', async () => {
    const s = score(70);
    s.checks = s.checks.filter((c) => c.fix_kind !== 'dates_format');
    mockHttp(() => pair(s));
    render(<AtsScoreCard ready onFixAll={vi.fn()} />);
    await openPanel();
    expect(screen.queryByRole('button', { name: 'Fix all' })).not.toBeInTheDocument();
  });

  it('shows the Improve all slot and a notice', async () => {
    mockHttp(() => pair(score(70)));
    render(<AtsScoreCard ready improveSlot={<button type="button">Improve all</button>} notice={<p>Dates fixed.</p>} />);
    await openPanel();
    expect(screen.getByRole('button', { name: 'Improve all' })).toBeInTheDocument();
    expect(screen.getByText('Dates fixed.')).toBeInTheDocument();
  });

  it('saves pending edits before scoring again', async () => {
    const calls = mockHttp(() => pair(score(70)));
    const order: string[] = [];
    const flush = vi.fn(async () => {
      order.push(`flush after ${calls.length} call(s)`);
    });
    render(<AtsScoreCard ready flush={flush} />);
    await openPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(order).toEqual(['flush after 1 call(s)']);
  });

  it('says so, and shows no invented number, when scoring fails', async () => {
    mockHttp(() => apiError(500, 'SERVER_ERROR'));
    render(<AtsScoreCard ready />);
    await screen.findByTestId('ats-after-pending');
    expect(screen.getByTestId('ats-after-pending')).toHaveTextContent('–');
    await openPanel();
    expect(await screen.findByText(/couldn't work out your score/)).toBeInTheDocument();
  });

  it('works the score out again after the canvas has been saved', async () => {
    let n = 0;
    const calls = mockHttp(() => pair(score(70 + 8 * n++)));
    const { rerender } = render(<AtsScoreCard ready savedCount={0} />);
    await screen.findByTestId('ats-after');
    expect(screen.getByTestId('ats-after')).toHaveTextContent('70');
    rerender(<AtsScoreCard ready savedCount={1} />);
    await vi.waitFor(() => expect(screen.getByTestId('ats-after')).toHaveTextContent('78'), { timeout: 4000 });
    expect(calls).toHaveLength(2);
  });

  it('does not ask again when nothing was saved', async () => {
    const calls = mockHttp(() => pair(score(70)));
    render(<AtsScoreCard ready savedCount={0} />);
    await screen.findByTestId('ats-after');
    await new Promise((r) => setTimeout(r, 1800));
    expect(calls).toHaveLength(1);
  });

  it('does not call the score a guarantee', async () => {
    mockHttp(() => pair(score(70)));
    render(<AtsScoreCard ready />);
    await openPanel();
    expect(screen.getByText(/our own checklist, not a promise/)).toBeInTheDocument();
  });

  it('copes with a score stored before groups existed (no bars, still the number)', async () => {
    const old = { ...score(70), groups: undefined };
    mockHttp(() => pair(old));
    render(<AtsScoreCard ready />);
    await screen.findByTestId('ats-after');
    await openPanel();
    expect(screen.getByRole('img', { name: 'ATS score 70 out of 100' })).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});
