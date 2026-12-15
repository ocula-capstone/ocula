import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { DoctorHoursPage } from '@/features/schedules/DoctorHoursPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The clinic's two doctors and their hours: Dr. Daisie at Taguig Tue/Thu 9–5, Dr. Jun at Taguig
// Mon/Wed/Fri 9–5 and Tue/Thu 3:30–5, both at Pasay weekday evenings.
vi.mock('@/mocks/samples', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/mocks/samples')>()),
  doctors: ['Dr. Jun Bueza', 'Dr. Daisie Bueza'],
}));

startFakeServer();

function renderPage() {
  const admin = fakeUser({ id: 'u-admin', role: 'admin' });
  configureClient({ getAccessToken: () => `access-${admin.id}`, refresh: async () => null });
  return renderWithProviders(<DoctorHoursPage />, { user: admin, route: '/admin/doctor-hours' });
}
const panel = (name: string) => screen.getByRole('region', { name: new RegExp(name) });

describe('DoctorHoursPage', () => {
  it("lists each branch's weekly hours by day", async () => {
    renderPage();
    const taguig = await screen.findByRole('region', { name: /Taguig/ });
    expect(await within(taguig).findByText('Tuesday · Dr. Daisie Bueza')).toBeInTheDocument();
    expect(
      within(taguig).getAllByText('9:00 AM – 5:00 PM · 30-minute visits').length,
    ).toBeGreaterThan(0);
  });

  it('adds hours, and refuses hours that overlap the same doctor at that branch', async () => {
    renderPage();
    await within(await screen.findByRole('region', { name: /Taguig/ })).findByText(
      'Tuesday · Dr. Daisie Bueza',
    );
    const add = async (day: string, from: string, to: string) => {
      await userEvent.click(screen.getByRole('button', { name: 'Add hours' }));
      const dialog = await screen.findByRole('dialog', { name: 'Add hours' });
      await userEvent.selectOptions(within(dialog).getByLabelText('Doctor'), 'Dr. Daisie Bueza');
      await userEvent.selectOptions(
        within(dialog).getByLabelText('Branch'),
        'MRB Optical Clinic Taguig',
      );
      await userEvent.selectOptions(within(dialog).getByLabelText('Day'), day);
      await userEvent.clear(within(dialog).getByLabelText('From'));
      await userEvent.type(within(dialog).getByLabelText('From'), from);
      await userEvent.clear(within(dialog).getByLabelText('To'));
      await userEvent.type(within(dialog).getByLabelText('To'), to);
      await userEvent.click(within(dialog).getByRole('button', { name: 'Add hours' }));
      return dialog;
    };
    const clash = await add('Tuesday', '10:00', '12:00');
    expect(await within(clash).findByText(/This overlaps 09:00–17:00/)).toBeInTheDocument();
    await userEvent.click(within(clash).getByRole('button', { name: 'Cancel' }));

    await add('Saturday', '09:00', '12:00');
    // The open window hides the page until the save is done, so look again until it has closed.
    await waitFor(() =>
      expect(within(panel('Taguig')).getByText('Saturday · Dr. Daisie Bueza')).toBeInTheDocument(),
    );
  });

  it("staff can use it too, picking from the clinic's doctors", async () => {
    const staff = fakeUser({ id: 'u-staff', role: 'staff' });
    configureClient({ getAccessToken: () => `access-${staff.id}`, refresh: async () => null });
    renderWithProviders(<DoctorHoursPage />, { user: staff, route: '/staff/doctor-hours' });
    await userEvent.click(await screen.findByRole('button', { name: 'Add hours' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add hours' });
    expect(
      await within(dialog).findByRole('option', { name: 'Dr. Daisie Bueza' }),
    ).toBeInTheDocument();
  });
});
