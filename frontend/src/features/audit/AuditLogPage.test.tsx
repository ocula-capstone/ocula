import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { AuditLogPage } from '@/features/audit/AuditLogPage';
import { ACTION_FILTERS, actionWords } from '@/features/audit/format';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

vi.mock('@/mocks/demo', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/mocks/demo')>()),
  patients: [
    {
      id: 'P-1',
      code: 'P-1',
      name: 'Ana Reyes',
      phone: null,
      lastVisit: null,
      nextRecall: null,
      branch: null,
      balance: 0,
      visits: 0,
    },
  ],
}));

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

  it('lists each opened patient record with a link to it, under its own filter', async () => {
    await fetch('http://localhost/api/patients/P-1/history', {
      headers: { Authorization: 'Bearer access-u-staff' },
    });
    renderPage();
    const list = await screen.findByRole('region', { name: /Entries/ });
    await within(list).findByText('Changed the clinic settings');
    await userEvent.selectOptions(screen.getByLabelText('What'), 'Patient record views');
    expect(
      await within(list).findByRole('link', { name: 'Open: Viewed a patient record' }),
    ).toHaveAttribute('href', '/admin/patients/P-1');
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
      'prescription.update',
      'appointment.no_show_undo',
    ])
      expect(actionWords(action)).not.toBe(action);
    expect(ACTION_FILTERS.map((f) => f.value)).toEqual(
      expect.arrayContaining(['branch.', 'recall.', 'company.']),
    );
  });
});
