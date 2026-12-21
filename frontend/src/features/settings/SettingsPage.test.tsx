import { QueryClient } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { currentToast } from '@/lib/undoToast';
import { PatientDashboard } from '@/features/dashboard/PatientDashboard';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

const PASAY = { id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' };

// The demo patient's file (Pat Patient), which GET /me/patient reads.
vi.mock('@/mocks/samples', async (original) => ({
  ...(await original<typeof import('@/mocks/samples')>()),
  patients: [
    {
      id: 'P-001013',
      code: 'P-001013',
      name: 'Pat Patient',
      phone: '+639175550113',
      lastVisit: null,
      nextRecall: null,
      branch: null,
      balance: 0,
      visits: 0,
    },
  ],
}));

startFakeServer();

describe('SettingsPage', () => {
  it('shows the signed-in person and links to change password', () => {
    renderWithProviders(<SettingsPage />, {
      user: fakeUser({
        role: 'staff',
        fullName: 'Sam Staff',
        phone: '+639171234567',
        email: 'staff@ocula.test',
        branches: [PASAY],
      }),
    });
    expect(screen.getByText('Sam Staff')).toBeInTheDocument();
    expect(screen.getByText('+639171234567')).toBeInTheDocument();
    expect(screen.getByText('staff@ocula.test')).toBeInTheDocument();
    expect(screen.getByText('MRB Optical Clinic Pasay')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change password' })).toHaveAttribute(
      'href',
      '/staff/change-password',
    );
  });

  it('patients have no branches row', () => {
    renderWithProviders(<SettingsPage />, { user: fakeUser({ role: 'patient' }) });
    expect(screen.queryByText('Branches')).toBeNull();
  });

  it('has no notification switches: they saved nothing and no settings API is planned', () => {
    renderWithProviders(<SettingsPage />, { user: fakeUser({ role: 'staff' }) });
    expect(screen.queryByRole('region', { name: 'Notifications' })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('the dashboard and Settings share the patient file: the ID survives a save', async () => {
    const pat = fakeUser({ id: 'u-patient', role: 'patient' });
    configureClient({ getAccessToken: () => `access-${pat.id}`, refresh: async () => null });
    renderWithProviders(
      <>
        <PatientDashboard />
        <SettingsPage />
      </>,
      { user: pat },
    );
    const panel = await screen.findByRole('region', { name: 'Your details' });
    expect(await screen.findByText('P-001013')).toBeInTheDocument();
    await userEvent.type(within(panel).getByLabelText('Occupation'), 'Nurse');
    await userEvent.click(within(panel).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(currentToast()?.message).toBe('Your details were saved'));
    expect(screen.getByText('P-001013')).toBeInTheDocument();
  });

  it('a patient changes their own address and occupation on the server', async () => {
    const pat = fakeUser({ id: 'u-patient', role: 'patient' });
    configureClient({ getAccessToken: () => `access-${pat.id}`, refresh: async () => null });
    const page = renderWithProviders(<SettingsPage />, { user: pat });
    const panel = await screen.findByRole('region', { name: 'Your details' });
    const address = await within(panel).findByLabelText('Address');
    const occupation = within(panel).getByLabelText('Occupation');
    // Cleared first: the fake server keeps what an earlier test saved.
    await userEvent.clear(address);
    await userEvent.type(address, '12 Mabini St, Pasay');
    await userEvent.clear(occupation);
    await userEvent.type(occupation, 'Teacher');
    await userEvent.click(within(panel).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(currentToast()?.message).toBe('Your details were saved'));
    // Opened again: the saved details come back from the server.
    page.unmount();
    renderWithProviders(<SettingsPage />, { user: pat });
    expect(await screen.findByDisplayValue('12 Mabini St, Pasay')).toBeInTheDocument();
    expect(screen.getByLabelText('Occupation')).toHaveValue('Teacher');
    expect(screen.getByText(/To change your name, phone number or email/)).toBeInTheDocument();
  });

  it('the admin changes the clinic settings; out-of-range values say the range', async () => {
    const reload = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const admin = fakeUser({ id: 'u-admin', role: 'admin' });
    configureClient({ getAccessToken: () => `access-${admin.id}`, refresh: async () => null });
    renderWithProviders(<SettingsPage />, { user: admin });
    const panel = await screen.findByRole('region', { name: 'Clinic settings' });
    const low = await within(panel).findByLabelText(/Low stock at/);
    expect(low).toHaveValue(3);
    const save = within(panel).getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();

    const window = within(panel).getByLabelText(/Call list shows checkups due within/);
    await userEvent.clear(window);
    await userEvent.type(window, '0');
    await userEvent.click(save);
    expect(await within(panel).findByText('Use 1 to 90.')).toBeInTheDocument();

    await userEvent.clear(window);
    await userEvent.type(window, '45');
    await userEvent.clear(low);
    await userEvent.type(low, '5');
    await userEvent.click(save);
    // Saved: the form takes the server's values and Save turns off again.
    await vi.waitFor(() => expect(save).toBeDisabled());
    expect(low).toHaveValue(5);
    // What the server works out from the settings is reloaded: slots, stock and recall lists.
    const reloaded = reload.mock.calls.map(([filters]) => filters?.queryKey?.[0]);
    expect(reloaded).toEqual(
      expect.arrayContaining(['slots', 'appointments', 'inventory', 'recalls']),
    );
    reload.mockRestore();
  });

  it('staff do not see the clinic settings', () => {
    renderWithProviders(<SettingsPage />, { user: fakeUser({ role: 'staff' }) });
    expect(screen.queryByRole('region', { name: 'Clinic settings' })).toBeNull();
  });
});

describe('PATCH /me/patient (fake server)', () => {
  const me = (user: string, method = 'GET', body?: unknown) =>
    fetch('http://localhost/api/me/patient', {
      method,
      headers: { Authorization: `Bearer access-${user}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  it('is for patients only, and answers with the same file GET /me/patient gives', async () => {
    expect((await me('u-staff', 'PATCH', { address: 'Taguig' })).status).toBe(403);
    const saved = await (await me('u-patient', 'PATCH', { occupation: 'Nurse' })).json();
    expect(saved).toEqual(await (await me('u-patient')).json());
    expect(saved).toMatchObject({ code: 'P-001013', occupation: 'Nurse' });
  });
});
