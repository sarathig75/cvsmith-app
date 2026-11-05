import { bulletsOf, lengthNotes } from './bulletLengths';
import { emptyDraft } from '../types/cvDraft';

const words = (n: number) => Array(n).fill('word').join(' ');

describe('bullet lengths', () => {
  it('reads marked lines as bullets, or every line when none is marked', () => {
    expect(bulletsOf(`• one\n- two\nplain`)).toEqual(['one', 'two']);
    expect(bulletsOf('one\ntwo')).toEqual(['one', 'two']);
  });

  it('counts short and long bullets per job and project, and leaves out those in range', () => {
    const d = emptyDraft('a@b.c');
    d.experience = [
      { id: 'e1', title: 'Lead', company: 'Acme', description: `• ${words(50)}\n• ${words(20)}` },
      { id: 'e2', title: 'Manager', company: 'B', description: `• ${words(7)}\n• ${words(9)}\n• ${words(20)}` },
      { id: 'e3', title: 'Fine', company: 'C', description: `• ${words(20)}` },
    ] as never;
    expect(lengthNotes(d)).toEqual([
      { where: 'Lead at Acme', short: 0, long: 1 },
      { where: 'Manager at B', short: 2, long: 0 },
    ]);
  });
});
