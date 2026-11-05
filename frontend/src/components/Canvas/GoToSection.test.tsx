import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { CanvasPage } from './CanvasPage';
import { mockHttp, sampleBalance, sampleUser } from '../../test/mockHttp';
import { useAuthStore } from '../../store/authStore';
import { emptyDraft } from '../../types/cvDraft';
import type { CV } from '../../types';

const cv: CV = {
  id: 'cv1', title: 'My CV', privacy: 'public', parsing_status: 'not_uploaded', parsing_error: null,
  parsing_parts: { basics: 'complete', experience: 'complete', extras: 'complete' }, json_resume: {},
  content: { ...emptyDraft('a@b.co'), personal: { ...emptyDraft().personal, name: 'Jane Doe' } },
  applied_parts: [], content_updated_at: null, created_at: '2026-01-01T00:00:00Z',
};

function Where() {
  return <span data-testid="where">{useLocation().search || 'no query'}</span>;
}

function open(path: string) {
  useAuthStore.getState().setAuth('t', sampleUser);
  mockHttp((req) => {
    if (req.url === '/api/billing/balance') return { status: 200, data: sampleBalance };
    if (req.url === '/api/ats') return { status: 200, data: { before: null, after: null } };
    return { status: 200, data: cv };
  });
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <Routes>
        <Route path="/canvas" element={<CanvasPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('opening the Canvas at a section (the Dashboard "Go to" buttons)', () => {
  it('opens at the section named in ?go=, focuses its first empty field, and drops the query', async () => {
    open('/canvas?go=personal');
    await screen.findByLabelText('Full Name');
    await vi.waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled(), { timeout: 4000 });
    expect(document.activeElement?.closest('[data-preview-target="personal"]')).not.toBeNull();
    expect(screen.getByTestId('where')).toHaveTextContent('no query');
  });

  it('does nothing special without ?go=', async () => {
    open('/canvas');
    await screen.findByLabelText('Full Name');
    await new Promise((r) => setTimeout(r, 300));
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });
});
