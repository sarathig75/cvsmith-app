import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { writingChecks } from './WritingChecks';
import type { Improvements } from './useSuggestedImprovements';
import type { AtsCheck } from '../../types';
import { emptyDraft } from '../../types/cvDraft';

const c = (id: string, label: string, kind: AtsCheck['fix_kind']): AtsCheck => ({
  id, label, passed: false, points: 0, max: 5, fix: `Fix ${id}`, group: 'writing', fix_kind: kind,
});
const failing = [
  c('A6', 'Bullets start with a strong verb', 'improve_wording'),
  c('A7', 'Achievements have numbers', 'go_experience'),
  c('A9', 'Bullets are 15 to 30 words', 'improve_wording'),
];
const item = (check: AtsCheck, opts?: { fix?: boolean; below?: React.ReactNode; points?: number }) => (
  <li key={check.id}>
    <span aria-label={`${opts?.points ?? check.max} points to gain`}>+{opts?.points ?? check.max}</span>
    {check.label}
    {opts?.below}
    {opts?.fix !== false && <button type="button">own fix {check.id}</button>}
  </li>
);
const imp = (over: Partial<Improvements>): Improvements => ({
  phase: 'done', round: 0, count: 2, applied: 0, accept: vi.fn(), undo: vi.fn(), predicted: null, ...over,
});
const draft = () => {
  const d = emptyDraft('a@b.c');
  d.experience = [{ id: 'e1', title: 'Manager', company: 'B', description: '• Led it\n• Ran it' }] as never;
  return d;
};
const show = (i: Improvements, goExperience = vi.fn()) =>
  render(<div>{writingChecks({ failing, item, imp: i, draft: draft(), goExperience })}</div>);

describe('Writing checks, split into ours and the user’s', () => {
  it('offers one Accept button for the checks the suggestions fix, and lists the others under "Needs you"', () => {
    show(imp({}));
    const box = within(screen.getByTestId('suggestions-box'));
    expect(box.getAllByRole('listitem').map((li) => li.textContent?.replace(/^\+\d+/, ''))).toEqual([
      'Bullets start with a strong verb',
      'Bullets are 15 to 30 words',
    ]);
    expect(box.getAllByRole('button', { name: /Accept 2 suggested improvements/ })).toHaveLength(1);
    expect(box.getByText(/One credit per description, 2 in all/)).toBeInTheDocument();
    const mine = within(screen.getByTestId('needs-you'));
    expect(mine.getByText('Achievements have numbers')).toBeInTheDocument();
    expect(mine.getAllByRole('button', { name: 'Go to work experience' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Accept/ })).toHaveLength(1);
  });

  it('after accepting, shows what was applied, and the checks still failing move to "Needs you" with the jobs named', async () => {
    const go = vi.fn();
    show(imp({ phase: 'applied', count: 0, applied: 2 }), go);
    expect(within(screen.getByTestId('suggestions-applied')).getByText(/2 improvements applied/)).toBeInTheDocument();
    expect(screen.queryByTestId('suggestions-box')).not.toBeInTheDocument();
    const you = within(screen.getByTestId('needs-you'));
    expect(you.getByText('Bullets start with a strong verb')).toBeInTheDocument();
    expect(you.getByText(/Manager at B: 2 bullets under 15 words/)).toBeInTheDocument();
    await userEvent.click(you.getByRole('button', { name: 'Go to work experience' }));
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('promises only the checks the server says would improve, and the rest wait under "Needs you"', () => {
    show(imp({ predicted: { improved: ['A9'], passing: ['A9'], gain: 5, delta: { A9: 3 } } }));
    const box = within(screen.getByTestId('suggestions-box'));
    expect(box.getByText('Bullets are 15 to 30 words')).toBeInTheDocument();
    expect(box.queryByText('Bullets start with a strong verb')).not.toBeInTheDocument();
    expect(box.getByText('Our suggestions fix these')).toBeInTheDocument();
    expect(box.getByText(/Your score would go up by about 5/)).toBeInTheDocument();
    expect(box.getByLabelText('3 points to gain')).toBeInTheDocument(); // the preview's figure, not the check's maximum (5)
    expect(within(screen.getByTestId('needs-you')).getByText('Bullets start with a strong verb')).toBeInTheDocument();
  });

  it('says "improve", not "fix", when a check gets better but still fails', () => {
    show(imp({ predicted: { improved: ['A9'], passing: [], gain: 2, delta: { A9: 2 } } }));
    expect(screen.getByText('Our suggestions improve these')).toBeInTheDocument();
  });

  it('shows no suggestions box when nothing would improve', () => {
    show(imp({ predicted: { improved: [], passing: [], gain: 0, delta: {} } }));
    expect(screen.queryByTestId('suggestions-box')).not.toBeInTheDocument();
    expect(within(screen.getByTestId('needs-you')).getByText('Bullets are 15 to 30 words')).toBeInTheDocument();
  });

  it('with nothing to accept, every open check is under "Needs you"', () => {
    show(imp({ count: 0 }));
    expect(screen.queryByTestId('suggestions-box')).not.toBeInTheDocument();
    const you = within(screen.getByTestId('needs-you'));
    for (const label of ['Bullets start with a strong verb', 'Achievements have numbers', 'Bullets are 15 to 30 words']) {
      expect(you.getByText(label)).toBeInTheDocument();
    }
  });
});
