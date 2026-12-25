import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { AuditLogPage } from '@/features/audit/AuditLogPage';
import { ACTION_FILTERS, actionWords, changeWords } from '@/features/audit/format';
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
const server = startFakeServer();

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

  it('shows what a correction changed under its words', async () => {
    server.use(
      http.get('*/api/audit-logs', () =>
        HttpResponse.json({
          items: [
            {
              id: 'a1',
              action: 'prescription.update',
              entity: 'prescription',
              entityId: 'rx1',
              data: { pd: { from: null, to: 62 } },
              createdAt: '2026-11-26T01:00:00Z',
              user: null,
            },
          ],
          total: 1,
        }),
      ),
    );
    renderPage();
    const list = await screen.findByRole('region', { name: /Entries/ });
    expect(await within(list).findByText('PD — → 62')).toBeInTheDocument();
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

describe('changeWords', () => {
  it('says what a correction changed, from → to, in the record’s own words', () => {
    expect(
      changeWords({
        odSphere: { from: -1.25, to: -1.5 },
        type: { from: 'spectacles', to: 'contact_lens' },
        notes: { from: null, to: 'Wear for reading' },
      }),
    ).toBe('OD sphere -1.25 → -1.50 · Lens Glasses → Contact lenses · Notes — → Wear for reading');
  });

  it('says nothing for data that is not a list of changes', () => {
    expect(changeWords({ fields: ['odSphere'] })).toBe('');
    expect(changeWords(null)).toBe('');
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
