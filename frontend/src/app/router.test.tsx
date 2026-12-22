import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useRoutes } from 'react-router';
import { expect, it, vi } from 'vitest';
import { router } from '@/app/router';
import { reportCrash } from '@/lib/errorMonitoring';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

startFakeServer();
vi.mock('@/lib/errorMonitoring', () => ({ reportCrash: vi.fn() }));

// The app's real route table, inside the test's router.
function App() {
  return useRoutes(router.routes);
}

it('loads a public page on first open', async () => {
  renderWithProviders(<App />, { route: '/login' });
  expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
});

it('loads a signed-in page inside the app frame', async () => {
  renderWithProviders(<App />, { user: fakeUser({ role: 'patient' }), route: '/me/notifications' });
  expect(await screen.findByRole('heading', { name: 'Notifications' })).toBeInTheDocument();
  expect(screen.getByRole('main')).toBeInTheDocument();
});

it('shows the crash page, not the error, when a page throws while rendering', async () => {
  function Boom(): never {
    throw new Error('secret stack detail');
  }
  vi.spyOn(console, 'error').mockImplementation(() => undefined); // React logs the caught error
  const { errorElement } = router.routes[0]; // the app's real root
  render(
    <RouterProvider
      router={createMemoryRouter([{ errorElement, children: [{ path: '/', element: <Boom /> }] }])}
    />,
  );
  expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Go to home' })).toHaveAttribute('href', '/');
  expect(screen.queryByText(/secret stack detail/)).not.toBeInTheDocument();
  expect(reportCrash).toHaveBeenCalledWith(new Error('secret stack detail'));
});
