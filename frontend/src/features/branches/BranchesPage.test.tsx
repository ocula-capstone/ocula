import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { BranchesPage } from '@/features/branches/BranchesPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The fake server's two branches (Pasay closes at 6:30 PM, Taguig at 5:00 PM) and two doctors. On
// Tuesday 24 Nov 2026 the weekly hours put Dr. Daisie at Taguig 9–5 and Dr. Jun there 3:30–5, and
// both at Pasay 5–6:30 PM, where each already has a 5:30 PM patient.
vi.mock('@/mocks/demo', async (importOriginal) => {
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
    ...(await importOriginal<typeof import('@/mocks/demo')>()),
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

const server = startFakeServer();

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
  it('while loading, the list has no count yet', async () => {
    server.use(http.get('*/api/branches', () => delay('infinite')));
    renderPage();
    expect(await screen.findByText('Loading the branches…')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Branches' })).toBeInTheDocument();
  });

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
    const result = await screen.findByRole('dialog', { name: 'Doctors in changed' });
    expect(result).toHaveTextContent('MRB Optical Clinic Taguig: 1 visit moved');
    expect(result).toHaveTextContent(
      'MRB Optical Clinic Pasay: Dr. Jun Bueza is not free at 5:30 PM. Move those visits first.',
    );
    expect(within(result).getByRole('link', { name: 'Open Appointments' })).toHaveAttribute(
      'href',
      '/admin/appointments',
    );
    await userEvent.click(within(result).getByRole('button', { name: 'Done' }));
    expect(
      await within(taguig).findByText(/Dr. Jun Bueza, 9:00 AM – 5:00 PM \(Dr. Daisie Bueza away\)/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Doctors in')).toHaveDisplayValue('Dr. Jun Bueza');

    // Straight to the other doctor: Taguig's change is undone first, then Dr. Daisie's turn is
    // tried at each branch Dr. Jun was scheduled; each branch says what happened.
    await userEvent.selectOptions(screen.getByLabelText('Doctors in'), 'Dr. Daisie Bueza');
    const ask2 = await screen.findByRole('dialog', { name: 'Dr. Daisie Bueza in?' });
    await userEvent.click(within(ask2).getByRole('button', { name: 'Change doctors' }));
    const result2 = await screen.findByRole('dialog', { name: 'Doctors in changed' });
    expect(result2).toHaveTextContent(
      'MRB Optical Clinic Taguig: back to Dr. Daisie Bueza; 1 visit moved back',
    );
    expect(result2).toHaveTextContent('MRB Optical Clinic Pasay: Dr. Daisie Bueza is not free');
    await userEvent.click(within(result2).getByRole('button', { name: 'Done' }));

    // Both doctors in again: the visits go back.
    await userEvent.selectOptions(screen.getByLabelText('Doctors in'), 'Both doctors');
    expect(
      await within(taguig).findByText(/Dr. Daisie Bueza, 9:00 AM – 5:00 PM$/),
    ).toBeInTheDocument();
  });

  it('says there is nothing to move when the other doctor is not scheduled that day', async () => {
    renderPage();
    // A Sunday: no hours. Set as the date picker does.
    fireEvent.change(screen.getByLabelText('Doctors in on'), { target: { value: '2026-11-29' } });
    const select = await screen.findByLabelText('Doctors in');
    await screen.findByRole('option', { name: 'Dr. Jun Bueza' });
    await vi.waitFor(() => expect(select).toBeEnabled());
    await userEvent.selectOptions(select, 'Dr. Jun Bueza');
    const ask = await screen.findByRole('dialog', { name: 'Dr. Jun Bueza in?' });
    expect(ask).toHaveTextContent('Dr. Daisie Bueza is not scheduled on Sun, Nov 29');
    expect(within(ask).getByRole('button', { name: 'Change doctors' })).toBeDisabled();
  });
});
