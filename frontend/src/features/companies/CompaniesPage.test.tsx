import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { CompaniesPage } from '@/features/companies/CompaniesPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The fake server's companies: Acme Corporation (the first 12 of these 14 patients), ACME Corp (the
// next 2, a duplicate) and Blue Harbor Logistics (none).
vi.mock('@/mocks/samples', async (original) => ({
  ...(await original<typeof import('@/mocks/samples')>()),
  patients: Array.from({ length: 14 }, (_, i) => ({
    id: `p-${i + 1}`,
    code: `P-${1000 + i}`,
    name: `Patient ${String(i + 1).padStart(2, '0')}`,
    phone: null,
    lastVisit: null,
    nextRecall: null,
    branch: null,
    balance: 0,
    visits: 0,
  })),
}));

startFakeServer();

function renderPage() {
  const user = fakeUser({ id: 'u-admin', role: 'admin', fullName: 'Ada Admin' });
  configureClient({ getAccessToken: () => `access-${user.id}`, refresh: async () => null });
  return renderWithProviders(<CompaniesPage />, { user, route: '/admin/companies' });
}
const list = () => screen.getByRole('region', { name: /Companies/ });
const row = (name: string) => within(list()).getByText(name).closest('li') as HTMLElement;
const more = async (name: string, item: string) => {
  await userEvent.click(within(row(name)).getByRole('button', { name: `More for ${name}` }));
  await userEvent.click(await screen.findByRole('menuitem', { name: item }));
};

it('adds, refuses a duplicate, merges, and removes only an unused company', async () => {
  renderPage();
  expect(await within(list()).findByText('Acme Corporation')).toBeInTheDocument();
  expect(row('Acme Corporation')).toHaveTextContent('12 patients');

  // Patients: the company's own records, each opening the patient's file.
  await userEvent.click(within(row('ACME Corp')).getByText('2 patients', { exact: false }));
  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByRole('link', { name: 'Patient 13' })).toHaveAttribute(
    'href',
    '/admin/patients/p-13',
  );
  expect(within(dialog).getAllByRole('link')).toHaveLength(2);
  await userEvent.keyboard('{Escape}');

  // "acme  corp." is ACME Corp: case, spaces and punctuation aside.
  await userEvent.click(screen.getByRole('button', { name: 'New company' }));
  await userEvent.type(screen.getByLabelText('Company name'), 'acme  corp.');
  await userEvent.click(screen.getByRole('button', { name: 'Add company' }));
  expect(await screen.findByText('ACME Corp is already on the list.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

  // In use: the server refuses and says to merge.
  await more('ACME Corp', 'Remove');
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
  expect(await screen.findByText(/Merge it into another company instead/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Keep' }));

  await more('ACME Corp', 'Merge into…');
  await userEvent.selectOptions(screen.getByLabelText('Keep'), 'Acme Corporation');
  await userEvent.click(screen.getByRole('button', { name: 'Merge' }));
  await waitFor(() => expect(within(list()).queryByText('ACME Corp')).toBeNull());
  expect(row('Acme Corporation')).toHaveTextContent('14 patients');

  await userEvent.click(screen.getByRole('button', { name: 'Rename Blue Harbor Logistics' }));
  const name = screen.getByLabelText('Company name');
  await userEvent.clear(name);
  await userEvent.type(name, 'Blue Harbour Logistics');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await within(list()).findByText('Blue Harbour Logistics')).toBeInTheDocument();

  await more('Blue Harbour Logistics', 'Remove');
  await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
  await waitFor(() => expect(within(list()).queryByText('Blue Harbour Logistics')).toBeNull());
});
