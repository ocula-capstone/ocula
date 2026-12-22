import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { RequireRole, BookRedirect } from '@/features/auth/RequireRole';
import { fakeUser, renderWithProviders } from '@/test/render';

// Two guarded areas, each with a home and a change-password page, as in the real router.
function renderAt(route: string, user = fakeUser({ role: 'staff' })) {
  return renderWithProviders(
    <Routes>
      <Route element={<RequireRole role="staff" />}>
        <Route path="/staff" element={<p>staff home</p>} />
        <Route path="/staff/change-password" element={<p>staff change password</p>} />
      </Route>
      <Route element={<RequireRole role="patient" />}>
        <Route path="/me" element={<p>patient home</p>} />
        <Route path="/me/change-password" element={<p>patient change password</p>} />
      </Route>
    </Routes>,
    { user, route },
  );
}

describe('RequireRole with a temporary password', () => {
  it('sends the user to their change-password page from anywhere in their area', () => {
    renderAt('/staff', fakeUser({ role: 'staff', mustChangePassword: true }));
    expect(screen.getByText('staff change password')).toBeTruthy();
  });

  it('lets them stay on the change-password page, with no redirect loop', () => {
    renderAt('/staff/change-password', fakeUser({ role: 'staff', mustChangePassword: true }));
    expect(screen.getByText('staff change password')).toBeTruthy();
  });

  it('checks the role first, so another area still ends on their own change-password page', () => {
    renderAt('/staff', fakeUser({ role: 'patient', mustChangePassword: true }));
    expect(screen.getByText('patient change password')).toBeTruthy();
  });

  it('leaves everyone else alone', () => {
    renderAt('/staff', fakeUser({ role: 'staff', mustChangePassword: false }));
    expect(screen.getByText('staff home')).toBeTruthy();
  });
});

describe('RequireRole when the saved session could not be restored', () => {
  const guarded = (
    <Routes>
      <Route element={<RequireRole role="staff" />}>
        <Route path="/staff" element={<p>staff home</p>} />
      </Route>
      <Route path="/clinic/login" element={<p>login page</p>} />
    </Routes>
  );

  it('sends a signed-out visitor to the clinic sign-in page', () => {
    renderWithProviders(guarded, { route: '/staff' });
    expect(screen.getByText('login page')).toBeTruthy();
  });

  it('shows a retry, not the login page, when the server could not be reached', async () => {
    const retry = vi.fn();
    renderWithProviders(guarded, { route: '/staff', auth: { unavailable: true, retry } });
    expect(screen.queryByText('login page')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
  });
});

// Shows where the redirect landed and what it carried.
function Landing({ name }: { name: string }) {
  const { state } = useLocation();
  return (
    <p>
      {name} {(state as { from?: string } | null)?.from ?? ''}
    </p>
  );
}

const routes = (
  <Routes>
    <Route path="/book" element={<BookRedirect />} />
    <Route path="/register" element={<Landing name="register" />} />
    <Route path="/me/appointments" element={<Landing name="my appointments" />} />
    <Route path="/staff" element={<Landing name="staff home" />} />
  </Routes>
);

describe('BookRedirect', () => {
  it('sends a signed-out visitor to register, and remembers to come back to appointments', () => {
    renderWithProviders(routes, { route: '/book' });
    expect(screen.getByText('register /me/appointments')).toBeInTheDocument();
  });

  it('sends a signed-in patient to their appointments', () => {
    renderWithProviders(routes, { user: fakeUser({ role: 'patient' }), route: '/book' });
    expect(screen.getByText('my appointments')).toBeInTheDocument();
  });

  it('sends staff to their own home, not the patient area', () => {
    renderWithProviders(routes, { user: fakeUser({ role: 'staff' }), route: '/book' });
    expect(screen.getByText('staff home')).toBeInTheDocument();
  });
});
