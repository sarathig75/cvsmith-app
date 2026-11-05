import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { LengthNotes } from './LengthNotes';
import { emptyDraft } from '../../types/cvDraft';

describe('LengthNotes', () => {
  it('names the jobs that need the user’s own words', () => {
    const d = emptyDraft('a@b.c');
    d.experience = [{ id: 'e1', title: 'Manager', company: 'B', description: '• Led it\n• Ran it' }] as never;
    render(<LengthNotes draft={d} />);
    expect(screen.getByText(/Manager at B: 2 bullets under 15 words/)).toBeInTheDocument();
  });

  it('says nothing when every bullet is in range', () => {
    const { container } = render(<LengthNotes draft={emptyDraft('a@b.c')} />);
    expect(container).toBeEmptyDOMElement();
  });
});
