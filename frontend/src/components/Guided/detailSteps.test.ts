import { describe, expect, it } from 'vitest';
import { detailSteps, hasMetric, roleDateProblem, yearOnlyEverywhere } from './detailSteps';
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
});
