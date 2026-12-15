import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage';
import * as authApi from '@/api/auth';
import { MOCK_CODE } from '@/mocks/handlers';
import type { LoginRequest, VerifyLoginRequest } from '@/types/auth';
import { startFakeServer } from '@/test/fakeServer';
import { renderWithProviders } from '@/test/render';

// Shows where the visitor ended up, and the return page that came with them.
function Landing({ name }: { name: string }) {
  const from = (useLocation().state as { from?: string } | null)?.from;
  return <p>{`${name} ${from ?? ''}`.trim()}</p>;
}

startFakeServer();

const routes = (
  <Routes>
    <Route path="/login" element={<LoginPage portal="patient" />} />
    <Route path="/clinic/login" element={<LoginPage portal="clinic" />} />
    <Route path="/register" element={<Landing name="register" />} />
    <Route path="/staff" element={<Landing name="staff home" />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/reset-password" element={<ResetPasswordPage />} />
  </Routes>
);
const fromRecords = { pathname: '/login', state: { from: '/me/records' } };

// The real API calls against the fake server; AuthProvider's own part is tested on its own.
const auth = {
  login: async (data: LoginRequest) => {
    const res = await authApi.login(data);
    return authApi.isCodeStep(res) ? res : res.user;
  },
  verifyLogin: async (data: VerifyLoginRequest) => (await authApi.verifyLogin(data)).user,
};

async function signIn(page: string, identifier: string) {
  renderWithProviders(routes, { route: page, auth });
  await userEvent.type(screen.getByLabelText('Email or Mobile Number'), identifier);
  await userEvent.type(screen.getByLabelText('Password'), 'password123');
  await userEvent.click(screen.getByRole('button', { name: 'Sign In' }));
}

describe('Login', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the return page when the visitor chooses "Create an account" instead', async () => {
    renderWithProviders(routes, { route: fromRecords });
    await userEvent.click(screen.getByRole('link', { name: 'Create an account' }));
    expect(screen.getByText('register /me/records')).toBeInTheDocument();
  });

  it('only the patient sign-in lists what patients can do', () => {
    const { unmount } = renderWithProviders(routes, { route: '/login' });
    expect(screen.getByText('Access Your Records')).toBeInTheDocument();
    unmount();
    renderWithProviders(routes, { route: '/clinic/login' });
    expect(screen.queryByText('Access Your Records')).toBeNull();
  });

  it('keeps patients and clinic accounts on their own sign-in page', async () => {
    await signIn('/login', 'staff@ocula.test');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This is the patient sign-in. Clinic staff sign in on the clinic page.',
    );
    // The patient page never shows the way to the clinic one.
    expect(screen.queryByRole('link', { name: /clinic/i })).toBeNull();
  });

  it('refuses a patient on the clinic page', async () => {
    await signIn('/clinic/login', 'patient@ocula.test');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This is the clinic sign-in. Patients sign in on the patient page.',
    );
  });

  it('signs clinic staff in with the emailed code', async () => {
    await signIn('/clinic/login', 'staff@ocula.test');

    expect(
      await screen.findByText(/We sent a 6-digit code to s•••@ocula.test/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Resend code in \d+ s/ })).toBeDisabled();
    const code = screen.getByLabelText('Sign-in code');
    await userEvent.type(code, '000000');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText(/That code is not right. 4 tries left./)).toBeInTheDocument();

    await userEvent.clear(code);
    await userEvent.type(code, MOCK_CODE);
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('staff home')).toBeInTheDocument();
  });

  it('keeps the return page on a phone too', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    renderWithProviders(routes, { route: fromRecords });
    await userEvent.click(screen.getByRole('link', { name: 'Create an account' }));
    expect(screen.getByText('register /me/records')).toBeInTheDocument();
  });

  it('a password reset asked from the clinic page leads back to the clinic page', async () => {
    const { unmount } = renderWithProviders(routes, { route: '/clinic/login' });
    await userEvent.click(screen.getByRole('link', { name: 'Forgot your password?' }));
    expect(screen.getByRole('link', { name: 'Back to sign in' })).toHaveAttribute(
      'href',
      '/clinic/login',
    );
    await userEvent.type(screen.getByLabelText('Email'), 'staff@ocula.test');
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    await screen.findByRole('status');
    unmount();

    // The emailed link, opened on the same device.
    renderWithProviders(routes, { route: '/reset-password?token=valid-token' });
    await userEvent.type(screen.getByLabelText('New password'), 'new-pass-123');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'new-pass-123');
    await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
    expect(await screen.findByRole('link', { name: 'Go to sign in' })).toHaveAttribute(
      'href',
      '/clinic/login',
    );
  });
});
