import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CanvasPage } from './CanvasPage';
import { mockHttp, sampleBalance, sampleUser } from '../../test/mockHttp';
import { useAuthStore } from '../../store/authStore';
import { emptyDraft } from '../../types/cvDraft';
import type { CV } from '../../types';

const cv: CV = {
  id: 'cv1', title: 'My CV', privacy: 'public', parsing_status: 'not_uploaded', parsing_error: null,
  parsing_parts: { basics: 'complete', experience: 'complete', extras: 'complete' }, json_resume: {},
  content: { ...emptyDraft('a@b.co'), personal: { ...emptyDraft().personal, name: 'Jane Doe' }, summary: 'Hello.' },
  applied_parts: [], content_updated_at: null, created_at: '2026-01-01T00:00:00Z',
};

function open() {
  useAuthStore.getState().setAuth('t', sampleUser);
  mockHttp((req) => {
    if (req.url === '/api/billing/balance') return { status: 200, data: sampleBalance };
    if (req.url === '/api/ats') return { status: 200, data: { before: null, after: null } };
    return { status: 200, data: cv };
  });
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<CanvasPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Improve all on the Canvas', () => {
  it('is offered to everyone; the one-field-at-a-time suggestions stay', async () => {
    open();
    expect(await screen.findByRole('button', { name: /Improve all/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Improve|Suggest/ }).length).toBeGreaterThan(1);
  });
});
