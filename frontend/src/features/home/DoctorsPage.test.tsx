import { screen } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { beforeAll, expect, it } from 'vitest';
import { configureClient } from '@/api/client';
import { BranchesPage } from '@/features/home/BranchesPage';
import { DoctorsPage } from '@/features/home/DoctorsPage';
import { startFakeServer } from '@/test/fakeServer';
import { renderWithProviders } from '@/test/render';

const server = startFakeServer();
// Signed out: the public lists answer without a token.
beforeAll(() => configureClient({ getAccessToken: () => null, refresh: async () => null }));

it('lists each doctor with the branches they work at', async () => {
  renderWithProviders(<DoctorsPage />);
  const jun = await screen.findByRole('listitem', { name: 'Dr. Jun Bueza' });
  expect(jun).toHaveTextContent('Pasay');
  expect(jun).toHaveTextContent('Taguig');
  expect(screen.getByRole('listitem', { name: 'Dr. Daisie Bueza' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Book an eye exam' })).toHaveAttribute('href', '/book');
});

it('says when there are no doctors to list', async () => {
  server.use(http.get('*/api/catalog/optometrists', () => HttpResponse.json([])));
  renderWithProviders(<DoctorsPage />);
  expect(await screen.findByText('No doctors listed yet')).toBeInTheDocument();
});

it('names each branch with the doctors there, and marks the address as coming', async () => {
  server.use(
    http.get('*/api/catalog/optometrists', () =>
      HttpResponse.json([
        {
          id: 'd1',
          fullName: 'Dr. Ana Cruz',
          branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
        },
      ]),
    ),
  );
  renderWithProviders(<BranchesPage />);
  const pasay = await screen.findByRole('region', { name: 'MRB Optical Clinic Pasay' });
  expect(pasay).toHaveTextContent('Dr. Ana Cruz');
  expect(pasay).toHaveTextContent('Address and hours coming soon');
});
