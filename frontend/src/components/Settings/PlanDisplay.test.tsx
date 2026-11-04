import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SettingsPage } from './SettingsPage';
import { PricingPage } from '../../pages/PricingPage';
import { ProtectedRoute } from '../Common/ProtectedRoute';
import { mockHttp, sampleBalance, sampleUser } from '../../test/mockHttp';
import { useAuthStore } from '../../store/authStore';

function at(path: string, balance = sampleBalance) {
  const calls = mockHttp((req) =>
    req.url === '/api/user' ? { status: 200, data: sampleUser } : req.url === '/api/billing/balance' ? { status: 200, data: balance } : { status: 204 },
  );
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/pricing" element={<PricingPage />} />
        </Route>
        <Route path="/" element={<h1>Start page</h1>} />
      </Routes>
    </MemoryRouter>,
  );
  return calls;
}

beforeEach(() => {
  useAuthStore.setState({ user: sampleUser, token: 't', sessionExpired: false } as never);
});

describe('credits shown from the server', () => {
  it('Settings shows the credits, the free suggestion and the bought exports and alignments', async () => {
    at('/settings');
    const box = await screen.findByTestId('balance-summary');
    expect(await within(box).findByText(/20 suggestion credits \(no expiry date\)/)).toBeInTheDocument();
    expect(within(box).getByText(/1 free suggestion left this month \(renews (1 November|November 1)\)/)).toBeInTheDocument();
    expect(within(box).getByText(/1 JSON export · 5 job alignments/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See prices' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to your CV' })).toBeInTheDocument();
  });

  it('Settings says when the free suggestion is used', async () => {
    at('/settings', { ...sampleBalance, free_suggestion_left: 0, suggestion_credits: 0 });
    expect(await screen.findByText(/Your free suggestion this month is used/)).toBeInTheDocument();
    expect(screen.getByText(/0 suggestion credits/)).toBeInTheDocument();
  });

  it('Pricing lists what is free and the three prices, with GST added at checkout', async () => {
    at('/pricing');
    expect(screen.getByText(/GST is added at checkout/)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Free' })).getByText('PDF download, unlimited')).toBeInTheDocument();
    const credits = screen.getByRole('region', { name: '20 suggestion credits' });
    expect(within(credits).getByText('Rs. 149')).toBeInTheDocument();
    expect(within(credits).getByText('Credits have no expiry date')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'JSON export' })).getByText('Rs. 199')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Align your CV to a job' })).getByText('Rs. 199')).toBeInTheDocument();
    // Payments are not built yet: the buy buttons are disabled.
    for (const b of screen.getAllByRole('button', { name: 'Buy (coming soon)' })) expect(b).toBeDisabled();
  });

  it('logs out from the header', async () => {
    const calls = at('/pricing');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('heading', { name: 'Start page' })).toBeInTheDocument();
    expect(useAuthStore.getState().token).toBeNull();
    expect(calls.some((c) => c.url === '/api/auth/logout')).toBe(true);
  });
});

describe('Prices page, opened from a payment prompt', () => {
  it('selects the card of the item that is missing', async () => {
    at('/pricing?item=alignment');
    const card = screen.getByRole('region', { name: 'Align your CV to a job' });
    expect(card).toHaveAttribute('aria-current', 'true');
    expect(within(card).getByText('Selected for you')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'JSON export' })).not.toHaveAttribute('aria-current');
  });
});
