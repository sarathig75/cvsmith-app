import { describe, expect, it } from 'vitest';
import { bulletKey } from '../../utils/rewritten';
import { detailSteps, hasMetric, roleDateProblem, stepGain, yearOnlyEverywhere } from './detailSteps';
import type { DetailStep } from './detailSteps';
import type { AtsCheck } from '../../types';
import { emptyDraft } from '../../types/cvDraft';
import type { CvDraft } from '../../types/cvDraft';

const complete = (): CvDraft => {
  const d = emptyDraft('a@b.c');
  d.personal = { ...d.personal, name: 'A B', phone: '1234567', location: 'Pune', linkedin: 'https://in/x' };
  d.experience = [{ id: 'e1', title: 'Manager', company: 'Acme', start: '2020-01', end: '2022-01', current: '', description: '• Led 5 teams' }];
  return d;
};

describe('detailSteps', () => {
  it('has no question for a CV with nothing missing', () => {
    expect(detailSteps(complete())).toEqual([]);
  });

  it('asks only for the contact details that are missing, and a link counts for LinkedIn or portfolio', () => {
    const d = complete();
    d.personal = { ...d.personal, phone: '', location: '', linkedin: '', portfolio: '' };
    expect(detailSteps(d)).toEqual([{ kind: 'contact', missing: ['phone', 'location', 'link'] }]);
    d.personal.portfolio = 'https://me.dev';
    expect(detailSteps(d)).toEqual([{ kind: 'contact', missing: ['phone', 'location'] }]);
  });

  it('asks for a missing job title or employer, per role, and ignores a blank entry', () => {
    const d = complete();
    d.experience = [
      { id: 'e1', title: '', company: 'Acme', start: '2020-01', end: '2022-01', current: '', description: '• Led 5 teams' },
      { id: 'e2', title: 'Lead', company: '', start: '2018-01', end: '2019-01', current: '', description: '' },
      { id: 'e3', title: '', company: '', start: '', end: '', current: '', description: '' },
    ];
    const steps = detailSteps(d);
    expect(steps.map((s) => s.kind)).toEqual(['job', 'job']);
    expect(steps[0]).toMatchObject({ id: 'e1', missing: ['title'] });
    expect(steps[1]).toMatchObject({ id: 'e2', missing: ['company'] });
  });

  it('asks for the dates of a role with no start, no end (unless current), or an end before its start', () => {
    const base = { id: 'e', title: 'T', company: 'C', description: '• x 5' };
    expect(roleDateProblem({ ...base, start: '', end: '2020', current: '' })).toBe(true);
    expect(roleDateProblem({ ...base, start: '2020-01', end: '', current: '' })).toBe(true);
    expect(roleDateProblem({ ...base, start: '2020-01', end: '', current: 'true' })).toBe(false);
    expect(roleDateProblem({ ...base, start: '2020-06', end: '2020-01', current: '' })).toBe(true);
    expect(roleDateProblem({ ...base, start: '2018', end: '2020', current: '' })).toBe(false);
  });

  it('asks about the date style only when every date is there but some show months and some only years', () => {
    const d = complete();
    d.experience = [
      { id: 'e1', title: 'A', company: 'B', start: '2020-01', end: '2022-01', current: '', description: '• Led 5 teams' },
      { id: 'e2', title: 'C', company: 'D', start: '2016', end: '2019', current: '', description: '• Ran 3 sites' },
    ];
    expect(detailSteps(d)).toEqual([{ kind: 'styles', ids: ['e2'] }]);
    d.experience[1].start = '';
    expect(detailSteps(d).map((s) => s.kind)).toEqual(['dates']); // a missing date comes first
  });

  it('asks for numbers only while fewer than 40% of the bullets have one, at most 5 bullets per job, free steps first', () => {
    const d = complete();
    d.personal.phone = '';
    const bullets = ['• Led the team', '• Ran the plan', '• Kept the budget', '• Wrote the notes', '• Built the tool', '• Taught the staff', '• Cut costs by 20%'];
    d.experience[0].description = bullets.join('\n');
    const steps = detailSteps(d);
    expect(steps.map((s) => s.kind)).toEqual(['contact', 'numbers']);
    const numbers = steps[1];
    expect(numbers.kind === 'numbers' && numbers.bullets.map((b) => b.n)).toEqual([1, 2, 3, 4, 5]); // bullet 7 has a number, 6 is the sixth
    expect(numbers.kind === 'numbers' && numbers.target.request).toMatchObject({ field: 'experience', entry_id: 'e1' });
    d.experience[0].description = '• Led 5 teams\n• Ran 3 sites\n• Kept the budget';
    expect(detailSteps(d).map((s) => s.kind)).toEqual(['contact']); // 2 of 3 have numbers: the check passes
  });

  it('does not count a year or a month as a number', () => {
    expect(hasMetric('Joined in 2019 and left in March')).toBe(false);
    expect(hasMetric('Cut costs by 20%')).toBe(true);
    expect(hasMetric('Managed a team of 12')).toBe(true);
    expect(hasMetric('Saved ₹ lakhs')).toBe(true);
  });

  it('shows every date as its year, marked years only', () => {
    const d = complete();
    d.education = [{ id: 'd1', degree: 'BSc', school: 'X', start: '2008-06', end: '2012', yearOnly: '' }];
    const out = yearOnlyEverywhere(d);
    expect(out.experience[0]).toMatchObject({ start: '2020', end: '2022', yearOnly: 'true' });
    expect(out.education[0]).toMatchObject({ start: '2008', end: '2012', yearOnly: 'true' });
  });

  it('says what a question could add: the points of its check, shared by the questions that fix the same check', () => {
    const c = (id: string, max: number, points = 0): AtsCheck => ({ id, label: id, passed: false, points, max, fix: 'x', group: 'g' });
    const checks = [c('A3', 11, 2), c('A5', 9), c('A7', 6), c('C2', 6), c('C3', 5), c('A2', 6)];
    const dates = (id: string): DetailStep => ({ kind: 'dates', id, label: id });
    const steps: DetailStep[] = [{ kind: 'contact', missing: ['phone'] }, dates('a'), dates('b'), dates('c'), { kind: 'skills', have: 0 }, { kind: 'education' }];
    expect(stepGain(steps[0], steps, checks)).toBe(9);          // 11 - 2 earned
    expect(stepGain(steps[1], steps, checks)).toBe(3);          // the 9 points of "Consistent dates" shared by 3 questions
    expect(stepGain(steps[4], steps, checks)).toBe(6);          // skills: the headings come with the last of skills and education
    expect(stepGain(steps[5], steps, checks)).toBe(11);         // education 5 + headings 6
    expect(stepGain(steps[0], steps, [])).toBeNull();           // without credits the points are not known
    expect(stepGain({ kind: 'role', label: 'r', target: { label: 'r', request: { field: 'experience', text: '' } } }, steps, checks)).toBeNull();
  });

  it('does not ask again about bullets the user left without a number, or that numbers could not help', () => {
    const d = complete();
    d.experience[0].description = '• Led the team\n• Ran the plan\n• Kept the budget';
    expect(detailSteps(d).find((s) => s.kind === 'numbers')).toMatchObject({ bullets: [{ n: 1 }, { n: 2 }, { n: 3 }] });
    const settled = { [bulletKey('Led the team')]: '1', [bulletKey('Ran the plan')]: '1' };
    const step = detailSteps(d, settled).find((s) => s.kind === 'numbers');
    expect(step).toMatchObject({ bullets: [{ n: 3, text: 'Kept the budget' }] });
    const all = { ...settled, [bulletKey('Kept the budget')]: '1' };
    expect(detailSteps(d, all).some((s) => s.kind === 'numbers')).toBe(false);   // nothing left to ask
  });
});
