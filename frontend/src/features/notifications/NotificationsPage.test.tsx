import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// Pat Patient on the fake server: three unread notifications and one read. Reads stay on the server
// for the whole file, so the tests run in order.
startFakeServer('u-patient');

function renderPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/me/notifications" element={<NotificationsPage />} />
      <Route path="/me/appointments" element={<p>My appointments page</p>} />
      <Route path="/me/orders" element={<p>My orders page</p>} />
    </Routes>,
    { user: fakeUser({ id: 'u-patient', role: 'patient' }), route: '/me/notifications' },
  );
}

describe('NotificationsPage', () => {
  it('lists the notifications newest first, unread ones marked', async () => {
    renderPage();
    const rows = await screen.findAllByRole('button', { name: /Appointment|glasses|checkup/ });
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Unread: Appointment confirmed'),
      expect.stringContaining('Unread: Your glasses are ready'),
      expect.stringContaining('Unread: Appointment tomorrow'),
      expect.not.stringContaining('Unread'),
    ]);
    expect(screen.getByText('3 unread')).toBeInTheDocument();
  });

  it('tapping an appointment notice marks it read and opens My appointments', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /Appointment confirmed/ }));
    expect(await screen.findByText('My appointments page')).toBeInTheDocument();
    renderPage();
    expect(await screen.findByText('2 unread')).toBeInTheDocument();
  });

  it('tapping glasses ready opens My orders', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: /Your glasses are ready/ }));
    expect(await screen.findByText('My orders page')).toBeInTheDocument();
  });

  it('Mark all read clears every unread mark', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Mark all read' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument(),
    );
    expect(screen.getAllByRole('button', { name: /Appointment|glasses|checkup/ })).toHaveLength(4);
    expect(screen.queryByText(/Unread:/)).not.toBeInTheDocument();
  });
});
