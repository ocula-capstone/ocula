import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRegisterForm } from '@/features/auth/forms';
import { RegisterPage, RegisterScreen } from '@/features/auth/RegisterPage';
import { landingFor } from '@/features/auth/authContext';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// Shows where the visitor ended up, and the return page that came with them.
function Landing({ name }: { name: string }) {
  const from = (useLocation().state as { from?: string } | null)?.from;
  return <p>{`${name} ${from ?? ''}`.trim()}</p>;
}

const routes = (
  <Routes>
    <Route path="/register" element={<RegisterPage />} />
    <Route path="/register/company" element={<RegisterPage company />} />
    <Route path="/login" element={<Landing name="login" />} />
    <Route path="/me" element={<Landing name="patient home" />} />
    <Route path="/me/appointments" element={<Landing name="my appointments" />} />
  </Routes>
);
const fromBooking = { pathname: '/register', state: { from: '/me/appointments' } };

// The company search goes to the fake server (Acme Corporation, ACME Corp, Blue Harbor Logistics).
startFakeServer();

const phone = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));

describe('where a patient lands after signing in', () => {
  it('goes back to the page that sent them, when it is in their own area', () => {
    expect(landingFor('patient', '/me/appointments')).toBe('/me/appointments');
    expect(landingFor('staff', '/staff/billing')).toBe('/staff/billing');
  });

  it('goes to their own home when there is no page, or it is in someone else’s area', () => {
    expect(landingFor('patient', undefined)).toBe('/me');
    expect(landingFor('patient', '/staff/patients')).toBe('/me');
  });
});

describe('Register', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends someone who is already signed in back to where they were going', () => {
    renderWithProviders(routes, { user: fakeUser({ role: 'patient' }), route: fromBooking });
    expect(screen.getByText('my appointments')).toBeInTheDocument();
  });

  it('sends someone who is already signed in to their home when they came from nowhere', () => {
    renderWithProviders(routes, { user: fakeUser({ role: 'patient' }), route: '/register' });
    expect(screen.getByText('patient home')).toBeInTheDocument();
  });

  it('keeps the return page when the visitor chooses "Log In" instead', async () => {
    renderWithProviders(routes, { route: fromBooking });
    await userEvent.click(screen.getByRole('link', { name: 'Log In' }));
    expect(screen.getByText('login /me/appointments')).toBeInTheDocument();
  });

  it('keeps the return page on a phone too', async () => {
    phone();
    renderWithProviders(routes, { route: fromBooking });
    await userEvent.click(screen.getByRole('link', { name: 'Log In' }));
    expect(screen.getByText('login /me/appointments')).toBeInTheDocument();
  });

  it('after registering, lands on the page the visitor came for', async () => {
    const register = vi.fn().mockResolvedValue(undefined);
    renderWithProviders(routes, { route: fromBooking, auth: { register } });
    await userEvent.type(screen.getByLabelText('Full Name'), 'Maria Santos');
    await userEvent.type(screen.getByLabelText('Email Address (optional)'), 'maria@example.com');
    await userEvent.type(screen.getByLabelText('Contact Number'), '9171234567');
    await userEvent.type(screen.getByLabelText('Date of Birth'), '01/15/1990');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'password123');
    await userEvent.type(screen.getByLabelText('Confirm Password'), 'password123');
    // Not without the Data Privacy Notice ticked.
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Agree to the Data Privacy Notice to continue',
    );
    expect(register).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Data Privacy Notice' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    await userEvent.click(screen.getByRole('checkbox', { name: /Data Privacy Notice/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(await screen.findByText('my appointments')).toBeInTheDocument();
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ privacyConsent: true }));
  });
});

function MobileForm() {
  return <RegisterScreen form={useRegisterForm()} desktop={false} />;
}

describe('Date of Birth field on the register form', () => {
  it('shows the slashes as the person types', async () => {
    renderWithProviders(<MobileForm />);
    const box = screen.getByLabelText('Date of Birth');
    await userEvent.setup().type(box, '05211990');
    expect((box as HTMLInputElement).value).toBe('05/21/1990');
  });

  it('lets backspace delete back through a slash', async () => {
    renderWithProviders(<MobileForm />);
    const box = screen.getByLabelText('Date of Birth');
    const typing = userEvent.setup();
    await typing.type(box, '0521'); // shows 05/21/
    await typing.type(box, '{Backspace}'); // removes the slash, not stuck on it
    expect((box as HTMLInputElement).value).toBe('05/21');
  });
});

describe('/register/company', () => {
  it('an employee picks their company from the list, and it is sent with the sign-up', async () => {
    const register = vi.fn().mockResolvedValue(undefined);
    renderWithProviders(routes, { route: '/register/company', auth: { register } });
    // Email left empty: it is optional.
    await userEvent.type(screen.getByLabelText('Full Name'), 'Maria Santos');
    await userEvent.type(screen.getByLabelText('Contact Number'), '9171234567');
    await userEvent.type(screen.getByLabelText('Date of Birth'), '01/15/1990');
    await userEvent.type(screen.getByLabelText('Password', { exact: true }), 'password123');
    await userEvent.type(screen.getByLabelText('Confirm Password'), 'password123');
    await userEvent.click(screen.getByRole('checkbox', { name: /Data Privacy Notice/ }));

    // Not without a company from the list.
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    expect(await screen.findByText('Choose your company from the list.')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText('Company'), 'acm');
    await userEvent.click(await screen.findByRole('button', { name: 'Acme Corporation' }));
    expect(screen.getByLabelText('Company')).toHaveValue('Acme Corporation');
    await userEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    await vi.waitFor(() =>
      expect(register).toHaveBeenCalledWith(expect.objectContaining({ companyId: 'co-acme' })),
    );
    expect(register.mock.calls[0][0]).not.toHaveProperty('email');
  });

  it('the walk-in page has no company box, and points employees to their page', () => {
    renderWithProviders(routes, { route: '/register' });
    expect(screen.queryByLabelText('Company')).toBeNull();
    expect(screen.getByRole('link', { name: 'Sign up with your company' })).toHaveAttribute(
      'href',
      '/register/company',
    );
  });
});
