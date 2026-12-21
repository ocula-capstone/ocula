import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http } from 'msw';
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
  const v = (
    id: string,
    patient: string,
    day: string,
    time: string,
    patientId: string,
    status = 'Booked',
  ) => ({
    id,
    patient,
    patientId,
    branch: 'PASAY',
    day,
    time,
    service: 'Eye exam',
    doctor: null,
    status,
  });
  return {
    recalls: [
      rc('r1', 'Miguel Santos', 21),
      rc('r2', 'Liza Mendoza', 0, { dueDate: '2026-11-26' }),
      rc('r3', 'App User', -5, { dueDate: '2026-12-01', hasAccount: true, state: 'notified' }),
      rc('r4', 'Moved Away', 3, { dueDate: '2026-11-23' }),
    ],
    // Tomorrow (Fri 27 Nov) at Pasay: two open visits, one cancelled; plus one today.
    agenda: [
      v('v1', 'Late Caller', '2026-11-27', '2:00 PM', 'P-001013'), // Pat Patient's login
      v('v2', 'Rosa Cruz', '2026-11-27', '9:00 AM', 'P-v2'),
      v('v3', 'Cancelled Tomorrow', '2026-11-27', '10:00 AM', 'P-v3', 'Cancelled'),
      v('v4', 'Today Visit', '2026-11-26', '3:00 PM', 'P-v4'),
    ],
    // Each recall's patient lives at Pasay (the fake server files a recall under its patient's
    // branch).
    patients: [
      ...[
        ['r1', 'Miguel Santos'],
        ['r2', 'Liza Mendoza'],
        ['r3', 'App User'],
        ['r4', 'Moved Away'],
      ].map(([id, name]) => ({ id: `P-${id}`, name, branch: 'MRB Optical Clinic Pasay' })),
      { id: 'P-v2', branch: 'MRB Optical Clinic Pasay', phone: '+639170000002' },
    ],
    // One pair of glasses ready (its order OR-1036 is half paid: 500 owed), one still at the lab.
    receipts: [
      {
        id: 'OR-1036',
        patient: 'Miguel Santos',
        items: 'Frames',
        amount: 1000,
        status: 'Partial',
        ageDays: 3,
      },
    ],
    jobOrders: [
      { id: 'JO-1036', patient: 'Miguel Santos', item: 'Frames', stage: 'Ready' },
      { id: 'JO-1037', patient: 'Liza Mendoza', item: 'Frames', stage: 'In lab' },
    ],
    doctors: [],
    openSlots: [],
  };
});

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
const server = startFakeServer();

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

  it('Mark called saves today as the day they were called, and who called', async () => {
    renderPage();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Mark called, Miguel Santos' }),
    );
    expect(await screen.findByText('Called Thu, Nov 26 by Sam Staff')).toBeInTheDocument();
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

  it("Tomorrow's visits lists tomorrow's open visits in time order, saying who the app reminds", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: "Tomorrow's visits" }));
    const panel = await screen.findByRole('region', { name: /^Tomorrow/ });
    const names = within(panel)
      .getAllByText(/Rosa Cruz|Late Caller|Cancelled Tomorrow|Today Visit/, { selector: 'p' })
      .map((p) => p.textContent);
    expect(names).toEqual(['Rosa Cruz', 'Late Caller']);
    expect(within(panel).getByText('Gets an app reminder')).toBeInTheDocument();
    expect(within(panel).getByRole('link', { name: 'Call Rosa Cruz' })).toHaveAttribute(
      'href',
      'tel:+639170000002',
    );
  });

  it('Mark called on a visit saves who called and when, for every computer', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: "Tomorrow's visits" }));
    await userEvent.click(await screen.findByRole('button', { name: 'Mark called, Rosa Cruz' }));
    expect(await screen.findByText('Called Thu, Nov 26 by Sam Staff')).toBeInTheDocument();
  });

  it('Glasses ready lists the ready job orders with what is owed, and saves Mark called', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Glasses ready' }));
    const panel = await screen.findByRole('region', { name: /^Ready for pickup/ });
    expect(within(panel).getByText('Miguel Santos', { selector: 'p' })).toBeInTheDocument();
    expect(within(panel).queryByText('Liza Mendoza', { selector: 'p' })).not.toBeInTheDocument();
    expect(within(panel).getByText(/JO-1036 · .*500.* to pay/)).toBeInTheDocument();
    await userEvent.click(
      within(panel).getByRole('button', { name: 'Mark called, Miguel Santos' }),
    );
    expect(await screen.findByText('Called Thu, Nov 26 by Sam Staff')).toBeInTheDocument();
  });

  it("opens on the tab a link asks for (the dashboard's View ready orders)", async () => {
    renderWithProviders(<RecallsPage />, {
      user: fakeUser({
        role: 'staff',
        branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
      }),
      route: { pathname: '/staff/recalls', state: { tab: 'Glasses ready' } },
    });
    expect(await screen.findByRole('region', { name: /^Ready for pickup/ })).toBeInTheDocument();
  });

  it('each tab says it is loading while its list comes', async () => {
    for (const path of ['recalls', 'appointments', 'job-orders']) {
      server.use(http.get(`*/api/${path}`, () => delay('infinite')));
    }
    renderPage();
    expect(await screen.findByText('Loading the call list…')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: "Tomorrow's visits" }));
    expect(await screen.findByText('Loading tomorrow’s visits…')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Glasses ready' }));
    expect(await screen.findByText('Loading ready orders…')).toBeInTheDocument();
  });
});
