import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// Sam Staff on the fake server: a new online booking and low stock unread, checkup calls read.
startFakeServer('u-staff');

function renderPage() {
  return renderWithProviders(
    <Routes>
      <Route path="/staff/notifications" element={<NotificationsPage />} />
      <Route path="/staff/appointments" element={<p>Appointments page</p>} />
      <Route path="/staff/inventory" element={<p>Inventory page</p>} />
      <Route path="/staff/recalls" element={<p>Recalls page</p>} />
    </Routes>,
    { user: fakeUser({ id: 'u-staff', role: 'staff' }), route: '/staff/notifications' },
  );
}

describe('NotificationsPage for staff', () => {
  it('opens the page each staff notice is about', async () => {
    for (const [notice, page] of [
      [/New online booking/, 'Appointments page'],
      [/Low stock/, 'Inventory page'],
      [/Recalls to call/, 'Recalls page'],
    ] as const) {
      const { unmount } = renderPage();
      await userEvent.click(await screen.findByRole('button', { name: notice }));
      expect(await screen.findByText(page)).toBeInTheDocument();
      unmount();
    }
  });
});
