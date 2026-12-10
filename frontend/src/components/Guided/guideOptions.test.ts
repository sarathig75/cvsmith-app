import { describe, expect, it } from 'vitest';
import { guideOptions as allOptions, descriptionTargets } from './guideOptions';
import { hashText, rewriteKey } from '../../utils/rewritten';
import type { AtsCheck, AtsScore } from '../../types';
import { emptyDraft } from '../../types/cvDraft';

const words = (n: number) => Array(n).fill('word').join(' ');
const check = (id: string, over: Partial<AtsCheck> = {}): AtsCheck => ({
  id, label: `Check ${id}`, passed: false, points: 0, max: 5, fix: `Fix ${id}`, group: 'writing', fix_kind: 'improve_wording', ...over,
});
/** A passing check that makes the points available add up to 100, so a check point is a score point (the scale is 1). */
const rest = (checks: AtsCheck[]): AtsCheck => ({
  id: 'A1', label: 'Rest', passed: true, points: 5, max: Math.max(100 - checks.reduce((n, c) => n + c.max, 0), 5), fix: null, group: 'searchability',
});
const score = (checks: AtsCheck[], locked = false): AtsScore => ({
  score: 60, framework: 'ats-framework-v3', first_fix: null, checks: locked ? checks : [...checks, rest(checks)], groups: [], details_locked: locked,
});
const draft = () => {
  const d = emptyDraft('a@b.c');
  d.personal = { ...d.personal, name: 'A B', headline: 'Delivery Manager', phone: '1234567', location: 'Pune', linkedin: 'https://in/x' };
  d.summary = 'Delivery manager with eight years in retail.';
  d.experience = [{ id: 'e1', title: 'Manager', company: 'Acme', start: '2020-01', end: '2022-01', description: '• Led 5 teams' }] as never;
  d.projects = [{ id: 'p1', name: 'Portal', description: '• Built 3 portals' }] as never;
  return d;
};

/** The menu without the always-present spelling check (it has its own tests below). */
const guideOptions = (...args: Parameters<typeof allOptions>) => allOptions(...args).filter((o) => o.id !== 'spelling');

describe('guideOptions', () => {
  it('lists the descriptions of jobs then projects, one confirm screen each', () => {
    const t = descriptionTargets(draft());
    expect(t.map((x) => x.label)).toEqual(['Manager at Acme', 'Project: Portal']);
    expect(t[0].request).toMatchObject({ field: 'experience', entry_id: 'e1', context: { title: 'Manager', company: 'Acme' } });
  });

  it('offers the job descriptions with the most the failing checks could add', () => {
    const [o] = guideOptions(score([check('A6', { max: 10, points: 5 }), check('A9', { max: 5, points: 0 })]), draft());
    expect(o).toMatchObject({ id: 'jobs', kind: 'rewrite', gain: 10 });
    expect(o.targets).toHaveLength(2);
  });

  it('offers nothing to rewrite when the wording checks pass', () => {
    expect(guideOptions(score([check('A6', { passed: true, fix: null })]), draft())).toEqual([]);
  });

  it('offers to shorten a summary over 100 words, and to write one when there is none', () => {
    const long = draft();
    long.summary = words(120);
    expect(guideOptions(score([check('A13', { fix_kind: 'go_summary' })]), long).map((o) => o.title)).toEqual(['Shorten your summary']);
    const none = draft();
    none.summary = '';
    const o = guideOptions(score([check('C1', { group: 'completeness', fix_kind: 'go_summary' })]), none);
    expect(o.map((x) => x.title)).toEqual(['Write your professional summary']);
    expect(o[0].targets[0].request).toEqual({ field: 'summary', text: '' });
  });

  it('offers to write a missing headline', () => {
    const d = draft();
    d.personal.headline = '';
    const o = guideOptions(score([check('C4', { group: 'completeness', fix_kind: 'go_contact' })]), d);
    expect(o.some((x) => x.id === 'headline' && x.targets[0].request.field === 'headline')).toBe(true);
  });

  it('puts what no question can fix in one option that opens the editor at the first section', () => {
    const d = draft();
    d.skills = ['SQL', 'Excel', 'Jira', 'Scrum', 'Agile'];
    d.education = [{ id: 'd1', degree: 'BSc', school: 'X' }] as never;
    const o = guideOptions(score([
      check('A2', { label: 'Standard section headings', group: 'searchability', fix_kind: 'go_sections', max: 6 }),
    ]), d);
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ id: 'needs', kind: 'needs', gain: 6, goTo: 'experience' });
    expect(o[0].description).toBe('Standard section headings.');
  });

  it('fewer than five skills is a question ("add more"), not a link to the Advanced editor', () => {
    const d = draft();
    d.skills = ['SQL', 'Excel', 'Jira'];
    d.education = [{ id: 'd1', degree: 'BSc', school: 'X' }] as never;
    const o = guideOptions(score([check('C2', { group: 'completeness', fix_kind: 'go_skills', max: 6, points: 3.6 })]), d);
    expect(o.map((x) => x.id)).toEqual(['missing']);
    expect(o[0].steps).toEqual([{ kind: 'skills', have: 3 }]);
    expect(o[0].description).toBe('You have 3 skills and five or more count fully. We will ask you a few questions. All free.');
    expect(o[0].gain).toBe(2);                                           // 6 - 3.6 = 2.4 check points
    const done = guideOptions(score([{ ...check('C2', { group: 'completeness', fix_kind: 'go_skills', max: 6 }), passed: true, points: 6, fix: null }]), d);
    expect(done.some((x) => x.id === 'missing')).toBe(false);            // five reached: nothing to ask
  });

  it('a missing headline is offered once, as "Write your headline", not again under other details', () => {
    const d = draft();
    d.personal.headline = '';
    d.skills = ['SQL'];
    d.education = [{ id: 'd1', degree: 'BSc', school: 'X' }] as never;
    const o = guideOptions(score([check('C4', { group: 'completeness', fix_kind: 'go_contact', max: 4 })]), d);
    expect(o.map((x) => x.id)).toEqual(['headline']);
  });

  it('sorts the biggest gain first', () => {
    const d = draft();
    d.summary = words(120);
    const o = guideOptions(score([
      check('A13', { max: 4, fix_kind: 'go_summary' }), check('A6', { max: 10 }), check('A9', { max: 5 }),
    ]), d);
    expect(o.map((x) => [x.id, x.gain])).toEqual([['jobs', 15], ['summary', 4]]);
  });

  it('without the details of the score (no credits) it still offers what the CV itself calls for, without points', () => {
    const d = draft();
    d.skills = ['SQL'];
    d.education = [{ id: 'd1', degree: 'BSc', school: 'X' }] as never;
    const o = guideOptions(score([], true), d);
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ id: 'jobs', gain: null });
  });

  it('"Add what is missing" is one session, first: skills, education and each empty role as separate questions', () => {
    const d = draft();
    d.experience = [
      { id: 'e1', title: 'Manager', company: 'Acme', start: '2020-01', end: '2022-01', description: '• Led 5 teams' },
      { id: 'e2', title: 'Analyst', company: 'Beta', start: '2018-01', end: '2019-01', description: '' },
    ] as never;
    d.skills = [];
    const o = guideOptions(score([
      check('A6', { max: 20 }), check('A7', { max: 5 }), check('C2', { group: 'completeness', fix_kind: 'go_skills', max: 6 }),
      check('C3', { group: 'completeness', fix_kind: 'go_education', max: 5 }),
    ]), d);
    expect(o.map((x) => [x.id, x.kind])).toEqual([['missing', 'session'], ['jobs', 'rewrite']]);
    expect(o[0]).toMatchObject({ title: 'Add what is missing', gain: 36 });
    expect(o[0].steps?.map((s) => s.kind)).toEqual(['skills', 'education', 'role']); // free ones first, then the AI one
    expect(o[0].steps?.[2]).toMatchObject({ label: 'Analyst at Beta', target: { request: { field: 'experience', entry_id: 'e2', text: '' } } });
    expect(o[0].description).toBe('One role has no description and your skills list is empty and you have no education listed. We will ask you a few questions. Skills and education are free; each role description uses 1 credit after you confirm it.');
  });

  it('with only skills missing there is one free question and nothing to write', () => {
    const d = draft();
    d.skills = [];
    d.education = [{ id: 'd1', degree: 'BSc', school: 'X' }] as never;
    const o = guideOptions(score([check('C2', { group: 'completeness', fix_kind: 'go_skills', max: 6 })]), d);
    expect(o[0]).toMatchObject({ id: 'missing', targets: [], steps: [{ kind: 'skills' }] });
    expect(o[0].description).toMatch(/All free\.$/);
  });

  it('"Add the details only you know" is a session of short questions, with the points of the checks they fix', () => {
    const d = draft();
    d.personal.phone = '';
    d.experience[0].description = '• Led the team\n• Ran the plan';
    const o = guideOptions(score([
      check('A3', { group: 'searchability', fix_kind: 'go_contact', max: 11 }),
      check('A7', { group: 'writing', fix_kind: 'go_experience', max: 6 }),
      check('A6', { max: 8 }),
    ]), d);
    const details = o.find((x) => x.id === 'details');
    expect(details).toMatchObject({ kind: 'session', title: 'Add the details only you know', gain: 17 });
    expect(details?.steps?.map((s) => s.kind)).toEqual(['contact', 'numbers']);
    expect(details?.description).toBe('2 short questions: contact details, numbers for your achievements. Adding numbers can use 1 credit; you confirm it first. The rest is free.');
    expect(o.some((x) => x.id === 'needs')).toBe(false); // nothing left over for the Advanced editor
  });

  it('is all free when no numbers are asked, and is offered without points when the details of the score are locked', () => {
    const d = draft();
    d.personal.location = '';
    const locked = guideOptions(score([], true), d).find((x) => x.id === 'details');
    expect(locked).toMatchObject({ gain: null });
    expect(locked?.description).toBe('1 short question: contact details. All free.');
  });

  it('is not offered when the checks it would fix pass, and what it cannot fix stays as a link to the Advanced editor', () => {
    const d = draft();
    d.personal.phone = '';
    const o = guideOptions(score([
      check('A3', { passed: true, fix: null, group: 'searchability', fix_kind: 'go_contact' }),
      check('A2', { group: 'searchability', fix_kind: 'go_sections', max: 6 }),
    ]), d);
    expect(o.map((x) => x.id)).toEqual(['needs']);
    expect(o[0]).toMatchObject({ title: 'More to check in the Advanced editor' });
  });

  it('"Standard section headings" is fixed by adding the missing skills or education, so it is part of those questions', () => {
    const d = draft();
    d.skills = [];
    const o = guideOptions(score([
      check('C2', { group: 'completeness', fix_kind: 'go_skills', max: 6 }),
      check('A2', { label: 'Standard section headings', group: 'searchability', fix_kind: 'go_sections', max: 6 }),
    ]), d);
    expect(o.map((x) => x.id)).toEqual(['missing']);          // not also a link to the Advanced editor
    expect(o[0].gain).toBe(12);                                // the points of both checks
    expect(o[0].checks.map((c) => c.id)).toEqual(['C2', 'A2']);
  });

  it('the headings check stays a link to the Advanced editor when nothing we can ask would fix it', () => {
    const d = draft();
    d.skills = ['SQL'];
    d.education = [{ id: 'd1', degree: 'BSc', school: 'X' }] as never;
    const o = guideOptions(score([check('A2', { group: 'searchability', fix_kind: 'go_sections', max: 6 })]), d);
    expect(o.map((x) => x.id)).toEqual(['needs']);
  });

  it('always offers a free spelling check, last, when there is something written', () => {
    const o = allOptions(score([check('A6')]), draft());
    expect(o[o.length - 1]).toMatchObject({ id: 'spelling', title: 'Check spelling', kind: 'session', gain: null });
    expect(allOptions(score([]), emptyDraft('a@b.c')).some((x) => x.id === 'spelling')).toBe(false); // an empty CV has nothing to check
  });

  it('shows score points, not check points: together they can never be more than what is left to 100', () => {
    const d = draft();
    d.personal.phone = '';
    d.experience[0].description = '• Led the team\n• Ran the plan';
    // 130 points are available and 100 are earned: the score is 77, 23 is left. A check worth 13 adds 13 / 130 * 100 = 10.
    const checks = [
      check('A3', { group: 'searchability', fix_kind: 'go_contact', max: 13 }),
      check('A7', { group: 'writing', fix_kind: 'go_experience', max: 13 }),
      check('A6', { max: 4 }),
      { ...check('A1', { group: 'searchability' }), passed: true, points: 100, max: 100, fix: null },
    ];
    const o = allOptions({ ...score([], false), score: 77, checks }, d);
    expect(o.find((x) => x.id === 'details')?.gain).toBe(20);   // 26 check points are 20 score points
    expect(o.find((x) => x.id === 'jobs')?.gain).toBe(3);       // 4 check points
    const total = o.reduce((n, x) => n + (x.gain ?? 0), 0);
    expect(total).toBeLessThanOrEqual(23);                       // 100 - 77: 77 + 20 + 3 is 100, never 107
  });

  it('offers only the descriptions not yet rewritten (or found fine); an edited one is offered again', () => {
    const d = draft();
    d.experience = [
      { id: 'e1', title: 'A', company: 'B', description: '• Led it' },
      { id: 'e2', title: 'C', company: 'D', description: '• Ran it' },
    ] as never;
    const settled = { [rewriteKey('e1')]: hashText('• Led it') };
    expect(descriptionTargets(d, settled).map((t) => t.request.entry_id)).toEqual(['e2', 'p1']); // the job not yet rewritten, then the project
    d.experience[0].description = '• Led it, edited by the user';
    expect(descriptionTargets(d, settled).map((t) => t.request.entry_id)).toEqual(['e1', 'e2', 'p1']);
  });
});

describe('the "up to" numbers of the menu add up to what is left', () => {
  const opt = (gain: number | null) => ({ id: 'x', title: '', description: '', gain, kind: 'rewrite', targets: [], checks: [] }) as never;
  const gains = (options: never[]) => options.map((o: { gain: number | null }) => o.gain);

  it('never add up to more than the points left to 100, whatever the rounding', async () => {
    const { shareOut } = await import('./guideOptions');
    // The numbers the user saw: score 62, so 38 left, but 10 + 13 + 10 + 3 + 3 = 39 rounded one by one.
    const options = [opt(9.6), opt(12.6), opt(9.6), opt(3.4), opt(2.6)]; // exact: 37.8
    shareOut(options, 38);
    const g = gains(options) as number[];
    expect(g.reduce((a, b) => a + b, 0)).toBe(38);
    g.forEach((n, i) => expect(Math.abs(n - [9.6, 12.6, 9.6, 3.4, 2.6][i])).toBeLessThan(1)); // each stays within a point of its exact value
  });

  it('leaves options without points alone', async () => {
    const { shareOut } = await import('./guideOptions');
    const options = [opt(6.5), opt(null), opt(3.5)];
    shareOut(options, 20);
    expect(gains(options)).toEqual([7, null, 3]);                       // 10 exactly: 6.5 and 3.5 share the last point by fraction
  });

  it('options that count the same checks are only rounded, since together they can pass what is left', async () => {
    const { shareOut } = await import('./guideOptions');
    const options = [opt(36), opt(20.4)];
    shareOut(options, 40);
    expect(gains(options)).toEqual([36, 20]);
  });
});
