import { QueryClient } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

const PASAY = { id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' };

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
