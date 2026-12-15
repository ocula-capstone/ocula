import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { BranchesPage } from '@/features/branches/BranchesPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The fake server's two branches (Pasay closes at 6:30 PM, Taguig at 5:00 PM) and two doctors. On
// Tuesday 24 Nov 2026 the weekly hours put Dr. Daisie at Taguig 9–5 and Dr. Jun there 3:30–5, and
// both at Pasay 5–6:30 PM, where each already has a 5:30 PM patient.
vi.mock('@/mocks/samples', async (importOriginal) => {
  const visit = (id: string, patient: string, branch: string, time: string, doctor: string) => ({
    id,
    patient,
    branch,
    day: '2026-11-24',
    time,
    service: 'Eye exam',
    doctor,
    status: 'Booked',
  });
  return {
    ...(await importOriginal<typeof import('@/mocks/samples')>()),
    doctors: ['Dr. Jun Bueza', 'Dr. Daisie Bueza'],
    agenda: [
      visit('t1', 'Ana Taguig', 'TAGUIG', '10:00 AM', 'Dr. Daisie Bueza'),
      visit('p1', 'Pia Pasay', 'PASAY', '5:30 PM', 'Dr. Daisie Bueza'),
      visit('p2', 'Jon Pasay', 'PASAY', '5:30 PM', 'Dr. Jun Bueza'),
    ],
  };
});
vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-24T02:00:00Z'));

startFakeServer();

function renderPage() {
  const user = fakeUser({ id: 'u-admin', role: 'admin' });
  configureClient({ getAccessToken: () => `access-${user.id}`, refresh: async () => null });
  return renderWithProviders(<BranchesPage />, { user, route: '/admin/branches' });
}
const row = (name: string) =>
  within(screen.getByRole('region', { name: /Branches/ }))
    .getByText(name, { exact: false })
    .closest('li') as HTMLElement;

describe('BranchesPage', () => {
  it('lists each branch with its booking and closing time', async () => {
    renderPage();
    await screen.findByText(/MRB Optical Clinic Pasay/);
    expect(row('MRB Optical Clinic Pasay')).toHaveTextContent(
      'Online booking on · Closes at 6:30 PM',
    );
    expect(row('MRB Optical Clinic Taguig')).toHaveTextContent('Closes at 5:00 PM');
  });

  it('edits the closing time and turns online booking off', async () => {
    renderPage();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit MRB Optical Clinic Pasay' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Edit branch' });
    const time = within(dialog).getByLabelText('Closing time');
    await userEvent.clear(time);
    await userEvent.type(time, '19:00');
    await userEvent.click(
      within(dialog).getByLabelText('Patients can book this branch in the app'),
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Online booking off · Closes at 7:00 PM/)).toBeInTheDocument();
  });

  it("one doctor in alone: the other's visits move where they can, and a clash is reported", async () => {
    renderPage();
    const taguig = (await screen.findByText(/MRB Optical Clinic Taguig/)).closest(
      'li',
    ) as HTMLElement;
    expect(
      await within(taguig).findByText(/Dr. Daisie Bueza, 9:00 AM – 5:00 PM/),
    ).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Doctors in'), 'Dr. Jun Bueza');
    const ask = await screen.findByRole('dialog', { name: 'Dr. Jun Bueza in?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Change doctors' }));
    // Taguig moves; at Pasay Dr. Jun already has a 5:30 PM patient, so nothing moves there.
    const result = await screen.findByRole('dialog', { name: 'Not every visit moved' });
    expect(result).toHaveTextContent('MRB Optical Clinic Taguig: 1 visit moved');
    expect(result).toHaveTextContent(
      'MRB Optical Clinic Pasay: Dr. Jun Bueza is not free at 5:30 PM. Move those visits first.',
    );
    await userEvent.click(within(result).getByRole('button', { name: 'Done' }));
    expect(
      await within(taguig).findByText(/Dr. Jun Bueza, 9:00 AM – 5:00 PM \(Dr. Daisie Bueza away\)/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Doctors in')).toHaveDisplayValue('Dr. Jun Bueza');

    // Both doctors in again: the visits go back.
    await userEvent.selectOptions(screen.getByLabelText('Doctors in'), 'Both doctors');
    expect(
      await within(taguig).findByText(/Dr. Daisie Bueza, 9:00 AM – 5:00 PM$/),
    ).toBeInTheDocument();
  });
});
