import { screen } from '@testing-library/react';
import { useRoutes } from 'react-router';
import { expect, it } from 'vitest';
import { router } from '@/app/router';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

startFakeServer();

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
