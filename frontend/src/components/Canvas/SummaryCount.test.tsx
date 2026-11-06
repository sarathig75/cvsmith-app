import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { SummaryCount } from './SummaryCount';

const words = (n: number) => Array(n).fill('word').join(' ');

describe('SummaryCount', () => {
  it('says nothing for an empty summary', () => {
    const { container } = render(<SummaryCount id="c" text="  " />);
    expect(container).toBeEmptyDOMElement();
  });

  it('counts the words and stays quiet up to 100', () => {
    render(<SummaryCount id="c" text={words(100)} />);
    expect(screen.getByText('100 of 100 words')).toBeInTheDocument();
    expect(screen.queryByText(/over/)).not.toBeInTheDocument();
  });

  it('warns, but does not block, over 100', () => {
    render(<SummaryCount id="c" text={`${words(101)}\n${words(4)}`} />);
    expect(screen.getByText(/105 of 100 words · 5 over/)).toBeInTheDocument();
  });
});
