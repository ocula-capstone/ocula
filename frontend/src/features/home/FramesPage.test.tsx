import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { beforeAll, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { FramesPage } from '@/features/home/FramesPage';
import { startFakeServer } from '@/test/fakeServer';
import { renderWithProviders } from '@/test/render';

// Test-only stock: two frames on the shelf, one out everywhere, and a lens (not a frame).
vi.mock('@/mocks/samples', () => ({
  agenda: [],
  doctors: [],
  jobOrders: [],
  patients: [],
  receipts: [],
  recalls: [],
  scans: [],
  stock: [
    {
      sku: 'FR-1',
      item: 'Acetate frame',
      category: 'Frames',
      qty: 5,
      min: 1,
      details: { brand: 'Ray-Ban', frameShape: 'Round', frameColor: 'Black' },
    },
    {
      sku: 'FR-2',
      item: 'Metal frame',
      category: 'Frames',
      qty: 2,
      min: 1,
      details: { frameShape: 'Aviator', frameColor: 'Gold' },
    },
    {
      sku: 'FR-3',
      item: 'Kids frame',
      category: 'Frames',
      qty: 0,
      min: 1,
      details: { frameShape: 'Round', frameColor: 'Blue' },
    },
    { sku: 'LN-1', item: 'Progressive lens', category: 'Lenses', qty: 6, min: 1 },
  ],
}));

const server = startFakeServer();
// Signed out: the public catalog answers without a token.
beforeAll(() => configureClient({ getAccessToken: () => null, refresh: async () => null }));

const cards = () => screen.getAllByRole('listitem');

it('lists the frames with their price and stock per branch, never other products', async () => {
  renderWithProviders(<FramesPage />);
  expect(await screen.findByText('Ray-Ban Acetate frame')).toBeInTheDocument();
  expect(cards()).toHaveLength(3);
  expect(screen.queryByText('Progressive lens')).toBeNull();
  const rayBan = cards()[0];
  expect(rayBan).toHaveTextContent('₱2,500.00');
  expect(rayBan).toHaveTextContent('In stock at Pasay');
  expect(cards()[1]).toHaveTextContent('Out of stock');
  expect(screen.getByRole('link', { name: 'Book an eye exam' })).toHaveAttribute('href', '/book');
});

it('narrows by search and shape, and says when nothing matches', async () => {
  renderWithProviders(<FramesPage />);
  await screen.findByText('Ray-Ban Acetate frame');
  await userEvent.click(screen.getByRole('button', { name: /Shape/ }));
  await userEvent.click(await screen.findByRole('menuitemradio', { name: /Round/ }));
  expect(cards()).toHaveLength(2);
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search frames' }), 'ray-ban');
  expect(cards()).toHaveLength(1);
  await userEvent.type(screen.getByRole('searchbox', { name: 'Search frames' }), ' gucci');
  expect(screen.getByText('No frames match')).toBeInTheDocument();
});

it('keeps only the frames in stock at the branch picked', async () => {
  renderWithProviders(<FramesPage />);
  await screen.findByText('Ray-Ban Acetate frame');
  await userEvent.click(screen.getByRole('button', { name: /Branch/ }));
  await userEvent.click(await screen.findByRole('menuitemradio', { name: /Taguig/ }));
  expect(cards()).toHaveLength(2);
  expect(within(screen.getByRole('list')).queryByText('Kids frame')).toBeNull();
});

it('shows a failed load with Try again', async () => {
  server.use(
    http.get('*/api/catalog/products', () =>
      HttpResponse.json({ error: { code: 'x', message: 'Server down.' } }, { status: 500 }),
    ),
  );
  renderWithProviders(<FramesPage />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Server down.');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
});
