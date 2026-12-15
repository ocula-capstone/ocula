import { screen, within } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AppShell } from '@/app/AppShell';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// Three overdue recalls and one due today: only the overdue ones count on the badge.
vi.mock('@/mocks/samples', () => {
  const rc = (id: string, daysOverdue: number) => ({
    id,
    patientId: id,
    patient: id,
    phone: null,
    hasAccount: false,
    reason: 'Annual eye exam',
    dueDate: '2026-11-01',
    daysOverdue,
    state: 'pending',
    lastContactedOn: null,
  });
  return {
    recalls: [rc('a', 7), rc('b', 14), rc('c', 21), rc('d', 0)],
    // The fake server reads these when it loads.
    agenda: [],
    // Each recall's patient lives at Pasay (the fake server files a recall under its patient's
    // branch).
    patients: ['a', 'b', 'c', 'd'].map((id) => ({ id, branch: 'MRB Optical Clinic Pasay' })),
    doctors: [],
  };
});

// The overdue count comes from the fake server (GET /recalls?due=overdue).
const server = startFakeServer();

function renderStaff() {
  return renderWithProviders(
    <Routes>
      <Route path="/staff" element={<AppShell />}>
        <Route index element={<p>Home page</p>} />
      </Route>
    </Routes>,
    {
      user: fakeUser({
        role: 'staff',
        branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
      }),
      route: '/staff',
    },
  );
}

describe('AppShell badges', () => {
  it('Recalls shows how many recalls are overdue, readable by screen readers', async () => {
    renderStaff();
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(
      await within(nav).findByRole('link', { name: 'Recalls (3 overdue)' }),
    ).toBeInTheDocument();
  });

  it('the bell shows how many notifications are unread, from the server', async () => {
    server.use(
      http.get('*/api/me/notifications/unread-count', () => HttpResponse.json({ count: 2 })),
    );
    renderStaff();
    const bell = await screen.findByRole('link', { name: 'Notifications, 2 unread' });
    expect(bell).toHaveTextContent('2');
  });
});
