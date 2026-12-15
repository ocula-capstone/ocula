import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { configureClient } from '@/api/client';
import { AuditLogPage } from '@/features/audit/AuditLogPage';
import { ACTION_FILTERS, actionWords } from '@/features/audit/format';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The fake server's demo log: a settings change and a password reset by the admin, an order by
// staff, and the nightly no-shows.
startFakeServer();

function renderPage() {
  const admin = fakeUser({ id: 'u-admin', role: 'admin' });
  configureClient({ getAccessToken: () => `access-${admin.id}`, refresh: async () => null });
  return renderWithProviders(<AuditLogPage />, { user: admin, route: '/admin/audit-log' });
}

describe('AuditLogPage', () => {
  it('lists who did what in words, newest first, with System for the nightly jobs', async () => {
    renderPage();
    const list = await screen.findByRole('region', { name: /Entries/ });
    expect(await within(list).findByText('Changed the clinic settings')).toBeInTheDocument();
    expect(within(list).getByText('Marked no-shows (nightly)').closest('li')).toHaveTextContent(
      'System',
    );
    const rows = within(list).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Changed the clinic settings');
    // Each entry opens where its subject is; the nightly no-shows open Appointments.
    expect(
      within(rows[0]).getByRole('link', { name: 'Open: Changed the clinic settings' }),
    ).toHaveAttribute('href', '/admin/settings');
  });

  it('filters by what was done', async () => {
    renderPage();
    const list = await screen.findByRole('region', { name: /Entries/ });
    await within(list).findByText('Changed the clinic settings');
    await userEvent.selectOptions(screen.getByLabelText('What'), 'Staff password resets');
    await within(list).findByText("Reset a staff member's password");
    expect(within(list).queryByText('Changed the clinic settings')).toBeNull();
  });
});

describe('audit wording', () => {
  // Actions the backend writes under a computed name (users, branches and recalls services).
  it('puts every action the server writes into words, with a "What" choice for each area', () => {
    for (const action of [
      'user.enable',
      'user.disable',
      'branch.update',
      'branch.booking_toggle',
      'recall.contacted',
      'recall.booked',
      'recall.dismissed',
    ])
      expect(actionWords(action)).not.toBe(action);
    expect(ACTION_FILTERS.map((f) => f.value)).toEqual(
      expect.arrayContaining(['branch.', 'recall.', 'company.']),
    );
  });
});
