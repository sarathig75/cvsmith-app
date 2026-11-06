import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { mockHttp, sampleBalance, sampleUser } from './test/mockHttp';
import { useAuthStore } from './store/authStore';
import { emptyDraft } from './types/cvDraft';
import type { CV } from './types';

const cv: CV = {
  id: 'cv1', title: 'My CV', privacy: 'public', parsing_status: 'not_uploaded', parsing_error: null,
  parsing_parts: { basics: 'complete', experience: 'complete', extras: 'complete' }, json_resume: {},
  content: emptyDraft('a@b.co'), applied_parts: [], content_updated_at: null, created_at: '2026-01-01T00:00:00Z',
};

describe('guided route', () => {
  it.each(['/canvas', '/canvas/guided'])('%s shows the guided screen, not the form', async (path) => {
    useAuthStore.getState().setAuth('t', sampleUser);
    mockHttp((req) => {
      if (req.url === '/api/billing/balance') return { status: 200, data: sampleBalance };
      if (req.url === '/api/auth/refresh') return { status: 200, data: { access_token: 't', token_type: 'bearer', user: sampleUser } };
      if (req.url === '/api/ats') return { status: 200, data: { before: null, after: null } };
      return { status: 200, data: cv };
    });
    render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('region', { name: 'What to improve' })).toBeInTheDocument(), { timeout: 4000 });
    expect(screen.queryByLabelText('Professional Summary')).not.toBeInTheDocument();
  });
});

describe('routes', () => {
  it.each(['/canvas/advanced', '/canvas?go=skills'])('%s shows the form Canvas', async (path) => {
    useAuthStore.getState().setAuth('t', sampleUser);
    mockHttp((req) => {
      if (req.url === '/api/billing/balance') return { status: 200, data: sampleBalance };
      // the session keep-alive asks for a new token as soon as the app opens
      if (req.url === '/api/auth/refresh') return { status: 200, data: { access_token: 't', token_type: 'bearer', user: sampleUser } };
      if (req.url === '/api/ats') return { status: 200, data: { before: null, after: null } };
      return { status: 200, data: cv };
    });
    render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Your CV' })).toBeInTheDocument());
    await waitFor(() => expect(screen.getByLabelText('Professional Summary')).toBeInTheDocument(), { timeout: 4000 });
  });
});
