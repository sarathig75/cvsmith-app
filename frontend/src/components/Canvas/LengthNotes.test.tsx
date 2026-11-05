import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { LengthNotes } from './LengthNotes';
import { emptyDraft } from '../../types/cvDraft';

const draft = () => {
  const d = emptyDraft('a@b.c');
  d.experience = [{ id: 'e1', title: 'Manager', company: 'B', description: '• Led it\n• Ran it' }] as never;
  return d;
};

describe('LengthNotes', () => {
  it('names the jobs that still need the user’s own words, once the suggestions have had their turn', () => {
    render(<LengthNotes draft={draft()} phase="applied" />);
    expect(screen.getByText(/Manager at B: 2 bullets under 15 words/)).toBeInTheDocument();
  });

  it('says nothing while "Accept N suggested improvements" is still on offer', () => {
    const { container } = render(<LengthNotes draft={draft()} phase="done" pending={2} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says nothing while the suggestions are still being looked for or applied', () => {
    const { container } = render(<LengthNotes draft={draft()} phase="looking" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says nothing when every bullet is in range', () => {
    const d = emptyDraft('a@b.c');
    const { container } = render(<LengthNotes draft={d} phase="done" />);
    expect(container).toBeEmptyDOMElement();
  });
});
