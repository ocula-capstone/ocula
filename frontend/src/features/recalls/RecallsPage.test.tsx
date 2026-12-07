import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RecallsPage } from '@/features/recalls/RecallsPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// "Now" is Thursday 26 Nov 2026 in Manila. The recalls live on the fake server for the whole file,
// so the tests run in order.
vi.mock('@/mocks/samples', () => {
  const rc = (
    id: string,
    patient: string,
    daysOverdue: number,
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    patientId: `P-${id}`,
    patient,
    phone: '09171234567',
    hasAccount: false,
    reason: 'Annual eye exam',
    dueDate: '2026-11-05',
    daysOverdue,
    state: 'pending',
    lastContactedOn: null,
    ...extra,
  });
  return {
    recalls: [
      rc('r1', 'Miguel Santos', 21),
      rc('r2', 'Liza Mendoza', 0, { dueDate: '2026-11-26' }),
      rc('r3', 'App User', -5, { dueDate: '2026-12-01', hasAccount: true, state: 'notified' }),
      rc('r4', 'Moved Away', 3, { dueDate: '2026-11-23' }),
    ],
    agenda: [],
    // Each recall's patient lives at Pasay (the fake server files a recall under its patient's branch).
    patients: ['r1', 'r2', 'r3', 'r4'].map((id) => ({
      id: `P-${id}`,
      branch: 'MRB Optical Clinic Pasay',
    })),
    doctors: [],
    openSlots: [],
  };
});

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
startFakeServer();

const renderPage = () =>
  renderWithProviders(<RecallsPage />, {
    user: fakeUser({
      role: 'staff',
      branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
    }),
  });
const group = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) });

describe('Recalls call list', () => {
  it('groups the patients by how late their checkup is, saying it in words', async () => {
    renderPage();
    expect(await screen.findByText('Miguel Santos', { selector: 'p' })).toBeInTheDocument();
    expect(within(group('Overdue')).getByText('Annual eye exam · 3 weeks overdue')).toBeVisible();
    expect(within(group('Due today')).getByText('Liza Mendoza', { selector: 'p' })).toBeVisible();
    expect(within(group('Upcoming')).getByText('Annual eye exam · due Tue, Dec 1')).toBeVisible();
    // A patient with a login was told by the app; no call needed.
    expect(within(group('Upcoming')).getByText('Notified in the app')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Call Miguel Santos' })).toHaveAttribute(
      'href',
      'tel:09171234567',
    );
  });

  it('Mark contacted saves today as the day they were called', async () => {
    renderPage();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Mark contacted, Miguel Santos' }),
    );
    expect(await screen.findByText('Called Thu, Nov 26')).toBeInTheDocument();
  });

  it('Dismiss asks first, with an optional reason, and takes them off the list', async () => {
    renderPage();
    await userEvent.click(
      await screen.findByRole('button', { name: 'More actions for Moved Away' }),
    );
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Dismiss' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Reason (optional)'), 'Moved to Cebu');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Dismiss' }));
    await vi.waitFor(() => expect(screen.queryByText('Moved Away', { selector: 'p' })).toBeNull());
  });

  it('searches the list by name on the server', async () => {
    renderPage();
    await screen.findByText('Miguel Santos', { selector: 'p' });
    await userEvent.type(screen.getByRole('searchbox', { name: /Search name or phone/ }), 'Liza');
    await vi.waitFor(() =>
      expect(screen.queryByText('Miguel Santos', { selector: 'p' })).toBeNull(),
    );
    expect(screen.getByText('Liza Mendoza', { selector: 'p' })).toBeInTheDocument();
  });

  it('searches for the word "overdue" like any other (it once shared the badge count\'s cache)', async () => {
    renderPage();
    await screen.findByText('Miguel Santos', { selector: 'p' });
    await userEvent.type(
      screen.getByRole('searchbox', { name: /Search name or phone/ }),
      'overdue',
    );
    expect(await screen.findByText('No one matches')).toBeInTheDocument();
  });
});
