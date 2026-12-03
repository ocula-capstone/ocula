import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from '@/features/auth/LoginPage';
import { renderWithProviders } from '@/test/render';

// Shows where the visitor ended up, and the return page that came with them.
function Landing({ name }: { name: string }) {
  const from = (useLocation().state as { from?: string } | null)?.from;
  return <p>{`${name} ${from ?? ''}`.trim()}</p>;
}

const routes = (
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/register" element={<Landing name="register" />} />
  </Routes>
);
const fromRecords = { pathname: '/login', state: { from: '/me/records' } };

describe('Login', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the return page when the visitor chooses "Create an account" instead', async () => {
    renderWithProviders(routes, { route: fromRecords });
    await userEvent.click(screen.getByRole('link', { name: 'Create an account' }));
    expect(screen.getByText('register /me/records')).toBeInTheDocument();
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
});
