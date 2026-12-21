import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { AppointmentsPage } from '@/features/appointments/AppointmentsPage';
import { useStartExam } from '@/features/exams/useExams';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';
import { http, HttpResponse } from 'msw';
import { PASAY } from '@/mocks/branches';

// 7 patients: the fake server puts the first 4 at Acme Corporation, the next 2 at ACME Corp.
vi.mock('@/mocks/samples', async (original) => ({
  ...(await original<typeof import('@/mocks/samples')>()),
  agenda: [],
  patients: Array.from({ length: 7 }, (_, i) => ({
    id: `p-${i + 1}`,
    code: `P-${1000 + i}`,
    name: `Patient ${i + 1}`,
    phone: null,
    lastVisit: null,
    nextRecall: null,
    branch: null,
    balance: 0,
    visits: 0,
  })),
}));

const server = startFakeServer();

function renderPage() {
  const user = fakeUser({ id: 'u-staff', role: 'staff', branches: [PASAY] });
  configureClient({ getAccessToken: () => `access-${user.id}`, refresh: async () => null });
  renderWithProviders(<AppointmentsPage />, { user, route: '/staff/appointments' });
}
const queue = () => screen.getByRole('region', { name: /Today at Acme Corporation/ });
const row = (name: string) => within(queue()).getByText(name).closest('li') as HTMLElement;

it("shows a company's queue for today and checks people in, also ones registered on site", async () => {
  renderPage();
  await userEvent.click(screen.getByRole('button', { name: 'Field work' }));
  expect(screen.getByText('Choose a company to see today’s queue.')).toBeInTheDocument();
  // The header says what this tab is; booking is on the Appointments tab.
  expect(screen.getByText(/Company eye-check days at/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Book an appointment' })).toBeNull();
  // The link employees sign up with, for the company's group chat or a QR poster.
  // setup() gives the test a clipboard to read back.
  await userEvent.setup().click(screen.getByRole('button', { name: 'Copy sign-up link' }));
  expect(await navigator.clipboard.readText()).toBe(`${location.origin}/register/company`);
  expect(screen.getByRole('button', { name: 'Link copied' })).toBeInTheDocument();
  await userEvent.selectOptions(
    await screen.findByRole('combobox', { name: 'Company' }),
    await screen.findByRole('option', { name: 'Acme Corporation' }),
  );
  expect(await within(queue()).findByText('Patient 1')).toBeInTheDocument();
  expect(screen.getByText('4 registered · 0 waiting · 0 in exam · 0 done')).toBeInTheDocument();

  await userEvent.click(
    within(row('Patient 2')).getByRole('button', { name: 'Check in Patient 2' }),
  );
  await waitFor(() => expect(row('Patient 2')).toHaveTextContent('Waiting'));
  expect(within(row('Patient 2')).queryByRole('button', { name: /Check in/ })).toBeNull();
  expect(screen.getByText('3 registered · 1 waiting · 0 in exam · 0 done')).toBeInTheDocument();

  // Someone without a file: a new patient, checked in at this company straight away.
  await userEvent.click(screen.getByRole('button', { name: 'Register patient' }));
  const dialog = await screen.findByRole('dialog', { name: 'New patient' });
  // The company is the one picked on the tab, so the window does not ask for it.
  expect(within(dialog).queryByLabelText('Company')).toBeNull();
  expect(within(dialog).getByText(/Acme Corporation/)).toBeInTheDocument();
  await userEvent.type(within(dialog).getByLabelText('Full name'), 'Nina Field');
  await userEvent.type(within(dialog).getByLabelText('Birth date'), '1990-05-21');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Create patient' }));
  await waitFor(() => expect(row('Nina Field')).toHaveTextContent('Waiting'));
  expect(screen.getByText('3 registered · 2 waiting · 0 in exam · 0 done')).toBeInTheDocument();
});

it('starting an exam anywhere reloads the queue, so the patient shows In exam at once', async () => {
  const reload = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
  function StartExam() {
    const start = useStartExam();
    const visit = {
      patientId: 'p-1',
      branchId: PASAY.id,
      appointmentId: 'a-1',
      optometristId: 'd-1',
    };
    return (
      <button type="button" onClick={() => start.mutate(visit)}>
        Start exam
      </button>
    );
  }
  renderWithProviders(<StartExam />);
  await userEvent.click(screen.getByRole('button', { name: 'Start exam' }));
  await waitFor(() =>
    expect(reload.mock.calls.map(([f]) => f?.queryKey?.[0])).toContain('field-work'),
  );
  reload.mockRestore();
});

it('says so when the company list cannot be loaded, with a retry', async () => {
  server.use(
    http.get('*/api/companies', () =>
      HttpResponse.json(
        { error: { code: 'server_error', message: 'Server error' } },
        { status: 500 },
      ),
    ),
  );
  renderPage();
  await userEvent.click(screen.getByRole('button', { name: 'Field work' }));
  expect(await screen.findByRole('button', { name: /Try again|Retry/ })).toBeInTheDocument();
});
