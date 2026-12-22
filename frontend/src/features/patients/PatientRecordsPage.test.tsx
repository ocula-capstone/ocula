import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PatientQuery } from '@/api/patients';
import { PatientRecordsPage } from '@/features/patients/PatientRecordsPage';
import { fakeUser, renderWithProviders } from '@/test/render';
import type { PatientSummary } from '@/types/clinic';

// Today is fixed so "Today" and "Nov 20" do not drift.
vi.mock('@/lib/dates', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/dates')>()),
  manilaToday: () => '2026-11-25',
}));

// The server is faked: every request is recorded, and it answers with `answer` (or fails).
const server = vi.hoisted(() => ({
  calls: [] as PatientQuery[],
  answer: { items: [] as PatientSummary[], total: 0 },
  count: 0,
  fail: false,
  created: [] as unknown[],
}));
vi.mock('@/api/patients', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/patients')>()),
  listPatients: async (query: PatientQuery) => {
    // The heading's head count asks for one row only.
    if (query.pageSize === 1 && !query.search) return { items: [], total: server.count };
    server.calls.push(query);
    // What the API client throws when the server cannot be reached.
    if (server.fail) {
      const { ApiError, NETWORK_ERROR } = await import('@/api/client');
      throw new ApiError(0, 'network_error', NETWORK_ERROR);
    }
    return server.answer;
  },
  createPatient: async (file: unknown) => {
    server.created.push(file);
    return 'uuid-new';
  },
}));
vi.mock('@/api/companies', () => ({
  listCompanies: async () => [
    { id: 'co-acme', name: 'Acme Corporation', patientCount: 1, createdBy: null, createdAt: '' },
  ],
}));
vi.mock('@/api/branches', () => ({
  listBranches: async () => [
    { id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' },
    { id: 'b-taguig', code: 'TAGUIG', name: 'MRB Optical Clinic Taguig' },
  ],
}));

const patient = (n: number, name: string, extra: Partial<PatientSummary> = {}): PatientSummary => ({
  id: `uuid-${n}`,
  code: `P-${String(n).padStart(6, '0')}`,
  name,
  phone: `+63917555${String(n).padStart(4, '0')}`,
  lastVisit: '2026-11-25',
  nextRecall: null,
  branch: 'MRB Optical Clinic Pasay',
  balance: 0,
  visits: n,
  ...extra,
});
const ANA = patient(1, 'Ana Reyes');
const DINA = patient(4, 'Dina Tan', {
  branch: 'MRB Optical Clinic Taguig',
  lastVisit: '2026-11-20',
  balance: 3200,
});
const NEW = patient(9, 'New Walkin', { phone: null, lastVisit: null, branch: null });

beforeEach(() => {
  server.calls = [];
  server.answer = { items: [ANA, DINA, NEW], total: 3 };
  server.count = 3;
  server.fail = false;
});

const staff = fakeUser({ role: 'staff' });
function Address() {
  return <p data-testid="address">{useLocation().search || '(none)'}</p>;
}
const render = (user = staff, route = '/staff/patients') =>
  renderWithProviders(
    <Routes>
      <Route
        path="/staff/patients"
        element={
          <>
            <PatientRecordsPage />
            <Address />
          </>
        }
      />
      <Route path="/staff/patients/:id" element={<p>Record page</p>} />
    </Routes>,
    { user, route },
  );
const last = () => server.calls[server.calls.length - 1];
const menu = (name: RegExp) => screen.getByRole('button', { name });
async function pick(trigger: RegExp, option: RegExp, kind = 'menuitemcheckbox') {
  await userEvent.click(menu(trigger));
  await userEvent.click(await screen.findByRole(kind, { name: option }));
  await userEvent.keyboard('{Escape}');
}

describe('Patient records', () => {
  it('shows the head count and one row per patient from the server', async () => {
    render();
    expect(await screen.findByText('3 patients across Pasay and Taguig')).toBeInTheDocument();
    const row = (await screen.findByText('Dina Tan')).closest('[role="row"], tr') as HTMLElement;
    expect(within(row).getByText('P-000004')).toBeInTheDocument();
    expect(within(row).getByText('0917 555 0004')).toBeInTheDocument();
    expect(within(row).getByText('Nov 20')).toBeInTheDocument();
    expect(within(row).getByText('Taguig')).toBeInTheDocument();
    expect(within(row).getByText('₱3,200')).toBeInTheDocument();
  });

  it('opens the record from anywhere on the row, but Book books that patient', async () => {
    render();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Book an appointment for Dina Tan' }),
    );
    // The booking window opens on the list, with the patient already filled in.
    const booking = await screen.findByRole('dialog', { name: 'Book an appointment' });
    expect(within(booking).getByText('Dina Tan')).toBeInTheDocument();
    expect(screen.queryByText('Record page')).toBeNull();
    render();
    await userEvent.click(await screen.findByText('0917 555 0004'));
    expect(await screen.findByText('Record page')).toBeInTheDocument();
  });

  it('shows a patient with no phone, visit or branch yet without breaking', async () => {
    render();
    const row = (await screen.findByText('New Walkin')).closest('[role="row"], tr') as HTMLElement;
    expect(within(row).getByText('No visit yet')).toBeInTheDocument();
    expect(within(row).getAllByText('—').length).toBeGreaterThanOrEqual(2);
  });

  it('opens on Walk-in, page 1 of 50, newest visit first, with nothing filtered', async () => {
    render();
    await screen.findByText('Ana Reyes');
    expect(last()).toEqual({
      search: undefined,
      homeBranchId: undefined,
      lastVisit: undefined,
      status: undefined,
      sort: 'recent',
      hasCompany: false,
      page: 1,
      pageSize: 50,
    });
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
  });

  it('sends the search to the server and keeps it in the address', async () => {
    render();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search patients' }), 'dina');
    await waitFor(() => expect(last().search).toBe('dina'));
    expect(screen.getByTestId('address')).toHaveTextContent('?q=dina');
    // One search once typing pauses, not one per letter (d, di, din, dina).
    expect(server.calls.filter((c) => c.search).map((c) => c.search)).toEqual(['dina']);
  });

  it('a link with ?q= opens the list already searched', async () => {
    render(staff, '/staff/patients?q=Ana%20Reyes');
    await screen.findByText('Ana Reyes');
    expect(last().search).toBe('Ana Reyes');
    expect(screen.getByRole('searchbox', { name: 'Search patients' })).toHaveValue('Ana Reyes');
  });

  it('Branch filters by the home branches picked; files with no home branch drop out', async () => {
    render();
    await screen.findByText('Ana Reyes');
    await pick(/^Branch\s*Select/, /^Pasay$/);
    await waitFor(() => expect(last().homeBranchId).toEqual(['b-pasay']));
    await pick(/^Branch\s*Pasay/, /^Taguig$/);
    await waitFor(() => expect(last().homeBranchId).toEqual(['b-pasay', 'b-taguig']));
  });

  it('Status takes several choices at once; Any status clears them and sends nothing', async () => {
    render();
    await screen.findByText('Ana Reyes');
    await userEvent.click(menu(/^Status\s*Select/));
    const options = (await screen.findAllByRole('menuitemcheckbox')).map((o) => o.textContent);
    expect(options).toEqual(['Any status', 'Has balance', 'Overdue recall', 'Due today']);
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Overdue recall' }));
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Has balance' }));
    // Ticked the other way round, but kept in the menu's order.
    await waitFor(() => expect(last().status).toEqual(['has_balance', 'overdue_recall']));
    expect(menu(/^Status\s*Has balance, Overdue recall/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Any status' }));
    await waitFor(() => expect(last().status).toBeUndefined());
  });

  it('Last visit takes several picks and sends the widest; Any time sends nothing', async () => {
    render();
    await screen.findByText('Ana Reyes');
    await pick(/^Last visit\s*Select/, /Today/);
    await waitFor(() => expect(last().lastVisit).toBe('today'));
    await pick(/^Last visit\s*Today/, /Last 30 days/);
    await waitFor(() => expect(last().lastVisit).toBe('30d'));
    await pick(/^Last visit\s*Today, Last 30 days/, /Any time/);
    await waitFor(() => expect(last().lastVisit).toBeUndefined());
  });

  it('App login sends has or has not; both, or Any, sends nothing', async () => {
    render();
    await screen.findByText('Ana Reyes');
    await pick(/^App login\s*Select/, /^No app login$/);
    await waitFor(() => expect(last().hasAccount).toBe(false));
    await pick(/^App login\s*No app login/, /^Has app login$/);
    await waitFor(() => expect(last().hasAccount).toBeUndefined());
    await pick(/^App login\s*Has app login, No app login/, /^No app login$/);
    await waitFor(() => expect(last().hasAccount).toBe(true));
    await pick(/^App login\s*Has app login/, /^Any$/);
    await waitFor(() => expect(last().hasAccount).toBeUndefined());
  });

  it('Walk-in and Company switch the list; Company shows each employer and filters by one', async () => {
    server.answer = { items: [{ ...ANA, company: 'Acme Corporation' }], total: 1 };
    render();
    await screen.findByText('Ana Reyes');
    expect(last().hasCompany).toBe(false);
    expect(screen.queryByRole('columnheader', { name: 'Company' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Company' }));
    await waitFor(() => expect(last().hasCompany).toBe(true));
    expect(screen.getByRole('columnheader', { name: 'Company' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Acme Corporation' })).toBeInTheDocument();
    await pick(/^Company\s*Select/, /Acme Corporation/, 'menuitemradio');
    await waitFor(() => expect(last().companyId).toBe('co-acme'));
    await userEvent.click(screen.getByRole('button', { name: 'Walk-in' }));
    await waitFor(() => expect(last().hasCompany).toBe(false));
    // The company pick belongs to the Company tab only.
    expect(last().companyId).toBeUndefined();

    // A search looks through both tabs, and shows each patient's company.
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search patients' }), 'ana');
    await waitFor(() => expect(last().search).toBe('ana'));
    expect(last().hasCompany).toBeUndefined();
    expect(screen.getByRole('columnheader', { name: 'Company' })).toBeInTheDocument();
  });

  it('Sort by takes several picks: the first goes to the server, the next break its ties', async () => {
    render();
    await screen.findByText('Ana Reyes');
    await userEvent.click(menu(/^Sort by\s*Select/));
    const options = (await screen.findAllByRole('menuitemcheckbox')).map((o) => o.textContent);
    expect(options).toEqual(['Recently visited', 'Name A–Z', 'Highest balance', 'Next recall']);
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Highest balance' }));
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Name A–Z' }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(last().sort).toBe('balance'));
    expect(menu(/^Sort by\s*Highest balance, then Name A–Z/)).toBeInTheDocument();
  });

  it('Clear all resets every filter and the search', async () => {
    render(staff, '/staff/patients?q=ana');
    await screen.findByText('Ana Reyes');
    await pick(/^Status\s*Select/, /Has balance/);
    await userEvent.click(await screen.findByRole('button', { name: 'Clear all' }));
    await waitFor(() =>
      expect(last()).toMatchObject({ search: undefined, status: undefined, sort: 'recent' }),
    );
  });

  it('asks the server for the next page and for a new page size', async () => {
    server.answer = { items: [ANA, DINA], total: 120 };
    render();
    await screen.findByText('Ana Reyes');
    await userEvent.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(last()).toMatchObject({ page: 2, pageSize: 50 }));
  });

  it('moves back to the last page when the list shrank under the page being asked for', async () => {
    server.answer = { items: [ANA, DINA], total: 120 };
    render();
    await screen.findByText('Ana Reyes');
    // Patients were removed elsewhere: page 2 no longer exists.
    server.answer = { items: [], total: 3 };
    await userEvent.click(screen.getByRole('button', { name: /next/i }));
    await waitFor(() => expect(server.calls.some((c) => c.page === 2)).toBe(true));
    await waitFor(() => expect(last().page).toBe(1));
  });

  it('says "No patients yet" when there are none, and "No patient matches" when a filter finds none', async () => {
    server.answer = { items: [], total: 0 };
    server.count = 0;
    const view = render();
    expect(await screen.findByText('No patients yet')).toBeInTheDocument();
    view.unmount();
    server.count = 3;
    render(staff, '/staff/patients?q=zzz');
    expect(await screen.findByText('No patient matches')).toBeInTheDocument();
  });

  it('shows the offline message with Try again when the server cannot be reached', async () => {
    server.fail = true;
    render();
    expect(await screen.findByText(/offline or the server can't be reached/i)).toBeInTheDocument();
    expect(screen.getByText(/^Showing/)).toHaveTextContent(/^Showing —/);
    const before = server.calls.length;
    server.fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(server.calls.length).toBeGreaterThan(before));
    expect(await screen.findByText('Ana Reyes')).toBeInTheDocument();
  });

  it('staff get a book button on every row; doctors only read the list', async () => {
    const view = render();
    await screen.findByText('Ana Reyes');
    expect(screen.getByRole('button', { name: 'New patient' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Book an appointment for/ })).toHaveLength(3);
    view.unmount();
    render(fakeUser({ role: 'optometrist' }));
    await screen.findByText('Ana Reyes');
    expect(screen.queryByRole('button', { name: /Book an appointment for/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New patient' })).toBeNull();
    // Patient logins are for staff and the admin to look after.
    expect(screen.queryByRole('button', { name: /^App login/ })).toBeNull();
  });

  it('a patient with a phone has a call button, on the table and the cards; one without has none', async () => {
    render(fakeUser({ role: 'optometrist' }));
    await screen.findByText('Ana Reyes');
    const check = async () => {
      expect(screen.getByRole('link', { name: 'Call Dina Tan' })).toHaveAttribute(
        'href',
        'tel:+639175550004',
      );
      expect(screen.queryByRole('link', { name: 'Call New Walkin' })).toBeNull();
      // Calling does not open the record.
      await userEvent.click(screen.getByRole('link', { name: 'Call Dina Tan' }));
      expect(screen.queryByText('Record page')).toBeNull();
    };
    await check();
    await userEvent.click(screen.getByRole('button', { name: 'Cards' }));
    await check();
  });

  it('shows the same patients as cards', async () => {
    render();
    await screen.findByText('Ana Reyes');
    await userEvent.click(screen.getByRole('button', { name: 'Cards' }));
    const card = screen.getByText('Dina Tan').closest('li') as HTMLElement;
    expect(within(card).getByText('P-000004')).toBeInTheDocument();
    expect(within(card).getByText('Taguig')).toBeInTheDocument();
  });

  it('New patient: the birth date is required; saving opens the new record', async () => {
    render(
      fakeUser({
        role: 'staff',
        branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'New patient' }));
    const form = await screen.findByRole('dialog', { name: 'New patient' });
    await userEvent.type(within(form).getByLabelText('Full name'), 'Lara Cruz');
    await userEvent.click(within(form).getByRole('button', { name: 'Create patient' }));
    expect(
      await within(form).findByText('Enter the birth date (a day in the past).'),
    ).toBeInTheDocument();
    expect(server.created).toHaveLength(0);

    await userEvent.type(within(form).getByLabelText('Birth date'), '1990-05-14');
    await userEvent.type(within(form).getByLabelText('Mobile number'), '0917 123 4567');
    await userEvent.click(within(form).getByRole('button', { name: 'Create patient' }));
    expect(await screen.findByText('Record page')).toBeInTheDocument();
    expect(server.created[0]).toMatchObject({
      fullName: 'Lara Cruz',
      birthDate: '1990-05-14',
      phone: '+639171234567',
      homeBranchId: 'b-pasay',
    });
  });
});
