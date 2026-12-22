import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { configureClient } from '@/api/client';
import { UsersPage } from '@/features/users/UsersPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The fake server's own demo accounts: Ada Admin, Sam Staff (Pasay), Tala Staff (Taguig), Tess Temp
// and Dr. Theo Temp, among others.
const server = startFakeServer();

function renderPage() {
  const user = fakeUser({ id: 'u-admin', role: 'admin', fullName: 'Ada Admin' });
  configureClient({ getAccessToken: () => `access-${user.id}`, refresh: async () => null });
  return renderWithProviders(<UsersPage />, { user, route: '/admin/users' });
}
const list = () => screen.getByRole('region', { name: /Accounts/ });
const row = (name: string) => within(list()).getByText(name).closest('li') as HTMLElement;

describe('UsersPage', () => {
  it('says the accounts are loading while they come', async () => {
    server.use(http.get('*/api/users', () => delay('infinite')));
    renderPage();
    expect(await within(list()).findByRole('status')).toHaveTextContent('Loading');
    // No count until there is one to give: "Accounts 0" would read as no accounts.
    expect(screen.getByRole('heading', { name: 'Accounts' })).toBeInTheDocument();
  });

  it('a failed list says so with Try again, never "0 accounts"', async () => {
    server.use(http.get('*/api/users', () => HttpResponse.json({}, { status: 500 })));
    renderPage();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(/0 accounts/)).toBeNull();
  });

  it('lists the clinic accounts with role and branch; the admin can only be edited', async () => {
    renderPage();
    expect(await within(list()).findByText('Sam Staff')).toBeInTheDocument();
    expect(row('Sam Staff')).toHaveTextContent('Clinic staff · MRB Optical Clinic Pasay');
    expect(row('Dr. Theo Temp')).toHaveTextContent('Has not changed the one-time password yet');
    expect(
      within(row('Ada Admin'))
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Edit']);
    // No patients here.
    expect(within(list()).queryByText('Pia Temp')).toBeNull();

    // Not signed in yet: Tess and Dr. Theo are still on their one-time password; Sam has signed in.
    await userEvent.click(screen.getByLabelText('Not signed in yet'));
    expect(within(list()).getByText('Tess Temp')).toBeInTheDocument();
    expect(within(list()).queryByText('Sam Staff')).toBeNull();
    await userEvent.click(screen.getByLabelText('Not signed in yet'));

    await userEvent.click(screen.getByRole('button', { name: 'Optometrist' }));
    await waitFor(() => expect(within(list()).queryByText('Sam Staff')).toBeNull());
    expect(within(list()).getByText('Dr. Theo Temp')).toBeInTheDocument();
  });

  it('New user makes the account, shows its one-time password once, and refuses an email in use', async () => {
    renderPage();
    const fill = async (email: string) => {
      await userEvent.click(screen.getByRole('button', { name: 'New user' }));
      const dialog = await screen.findByRole('dialog', { name: 'New user' });
      await userEvent.type(within(dialog).getByLabelText('Full name'), 'Rica Santos');
      await userEvent.type(within(dialog).getByLabelText('Email'), email);
      await userEvent.type(within(dialog).getByLabelText('Mobile number'), '0917 555 0101');
      await userEvent.click(await within(dialog).findByLabelText('MRB Optical Clinic Taguig'));
      await userEvent.click(within(dialog).getByRole('button', { name: 'Create account' }));
      return dialog;
    };

    // Nothing ticked yet is refused before sending.
    await userEvent.click(screen.getByRole('button', { name: 'New user' }));
    let dialog = await screen.findByRole('dialog', { name: 'New user' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create account' }));
    expect(await within(dialog).findByText('Choose at least one branch.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await fill('rica@ocula.test');
    const done = await screen.findByRole('dialog', { name: 'Account created' });
    expect(within(done).getByText(/^Temp-/)).toBeInTheDocument();
    // The clinic settings ask new accounts to change it (the default).
    expect(done).toHaveTextContent('they must change it when they first sign in');
    await userEvent.click(within(done).getByRole('button', { name: 'Done' }));
    expect(await within(list()).findByText('Rica Santos')).toBeInTheDocument();
    expect(row('Rica Santos')).toHaveTextContent('Clinic staff · MRB Optical Clinic Taguig');

    dialog = await fill('Rica@ocula.test');
    expect(
      await within(dialog).findByText('Another account already uses this email'),
    ).toBeInTheDocument();
  });

  it('disables an account (Undo in the toast) and gives a new one-time password', async () => {
    renderPage();
    await within(list()).findByText('Tala Staff');
    await userEvent.click(screen.getByRole('button', { name: 'More for Tala Staff' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Disable account' }));
    await waitFor(() => expect(row('Tala Staff')).toHaveTextContent('Disabled'));

    await userEvent.click(screen.getByRole('button', { name: 'More for Tala Staff' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Reset password' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Reset password' }));
    const reset = await screen.findByRole('dialog', { name: 'Password reset' });
    expect(within(reset).getByText(/^Temp-/)).toBeInTheDocument();
  });

  it("edits the admin's name, email and phone only (no role or branches)", async () => {
    renderPage();
    await within(list()).findByText('Ada Admin');
    await userEvent.click(screen.getByRole('button', { name: 'Edit Ada Admin' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit user' });
    expect(within(dialog).queryByLabelText('Role')).toBeNull();
    expect(within(dialog).queryByText('Works at')).toBeNull();
    const email = within(dialog).getByLabelText('Email');
    await userEvent.clear(email);
    await userEvent.type(email, 'new.admin@gmail.com');
    // Every sign-in account needs a mobile number; the demo admin has none yet.
    await userEvent.type(within(dialog).getByLabelText('Mobile number'), '0917 555 0199');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    // The fake server refuses role or branches for the admin (admin_protected), as the real one does.
    await waitFor(() => expect(row('Ada Admin')).toHaveTextContent('new.admin@gmail.com'));
    expect(screen.queryByRole('dialog', { name: 'Edit user' })).toBeNull();
  });
});
