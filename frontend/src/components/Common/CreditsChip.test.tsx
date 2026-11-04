import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Header } from './Header';
import { emptyBalance, mockHttp, sampleBalance } from '../../test/mockHttp';
import { useBalanceStore } from '../../store/balanceStore';

beforeEach(() => useBalanceStore.setState({ balance: null }));

function show(balance: typeof sampleBalance) {
  mockHttp((req) => (req.url === '/api/billing/balance' ? { status: 200, data: balance } : { status: 204 }));
  render(
    <MemoryRouter>
      <Header showNav />
    </MemoryRouter>,
  );
}

describe('credits in the header', () => {
  it('shows credits, exports and alignments, and lists the free suggestion on hover', async () => {
    show(sampleBalance);
    const chip = await screen.findByTestId('credits-chip');
    expect(chip).toHaveTextContent('20 credits · 1 export · 5 alignments');
    expect(chip).toHaveAttribute('href', '/settings');
    expect(chip.getAttribute('title')).toBe(
      '20 suggestion credits · 1 free suggestion left this month · 1 JSON export · 5 job alignments',
    );
  });

  it('shows 0 credits, not nothing, when there are none', async () => {
    show(emptyBalance);
    expect(await screen.findByTestId('credits-chip')).toHaveTextContent('0 credits · 0 exports · 0 alignments');
  });

  it('is not shown on the public pages', () => {
    mockHttp(() => ({ status: 200, data: sampleBalance }));
    render(
      <MemoryRouter>
        <Header showNav={false} />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('credits-chip')).not.toBeInTheDocument();
  });
});
