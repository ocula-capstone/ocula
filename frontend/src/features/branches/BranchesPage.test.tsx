import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { configureClient } from '@/api/client';
import { BranchesPage } from '@/features/branches/BranchesPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The fake server's two branches: Pasay closes at 6:30 PM, Taguig at 5:00 PM.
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
});
