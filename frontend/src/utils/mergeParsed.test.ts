import { mergeParsedIntoDraft } from './mergeParsed';
import { draftFromSaved, emptyDraft } from '../types/cvDraft';
import type { CvDraft } from '../types/cvDraft';

/** What the server sends as `content` while a CV is being read: the parsed parts as a Canvas draft. */
const parsed = draftFromSaved({
  personal: { name: 'Jane Doe', headline: 'Data Analyst', email: 'jane@cv.com', phone: '+44 1234', location: 'Leeds, GB', linkedin: '', portfolio: '' },
  summary: 'Analyst.',
  experience: [{ id: 'e1', title: 'Analyst', company: 'Acme', start: '2019-03', end: '', current: '', yearOnly: '', description: 'Dashboards.\n• Cut costs 10%' }],
});

const empty = (): CvDraft => emptyDraft();

describe('mergeParsedIntoDraft', () => {
  it('fills only empty fields and empty lists, never overwriting user input', () => {
    const current = empty();
    current.personal.name = 'Jane D. (typed)';
    current.skills = ['Typed skill'];
    const merged = mergeParsedIntoDraft(current, parsed);
    expect(merged.personal.name).toBe('Jane D. (typed)');
    expect(merged.personal.phone).toBe('+44 1234');
    expect(merged.skills).toEqual(['Typed skill']);
    expect(merged.experience).toHaveLength(1);
    expect(merged.summary).toBe('Analyst.');
  });

  it('replaces the pre-filled account email with the email from the CV', () => {
    const current = empty();
    current.personal.email = 'Login@Example.com';
    expect(mergeParsedIntoDraft(current, parsed, 'login@example.com').personal.email).toBe('jane@cv.com');
  });

  it('keeps an email the user typed themselves', () => {
    const current = empty();
    current.personal.email = 'typed@me.com';
    expect(mergeParsedIntoDraft(current, parsed, 'login@example.com').personal.email).toBe('typed@me.com');
  });

  it('keeps the account email when the CV has none', () => {
    const current = empty();
    current.personal.email = 'login@example.com';
    expect(mergeParsedIntoDraft(current, emptyDraft(), 'login@example.com').personal.email).toBe('login@example.com');
  });
});
