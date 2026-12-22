import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { JobOrdersPage } from '@/features/orders/JobOrdersPage';
import { currentToast } from '@/lib/undoToast';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The job orders live on the fake server. JO-12 belongs
// to order OR-12 (1,000 pesos, half paid); a job with no order of its own and an odd number is
// paid.
vi.mock('@/mocks/demo', () => {
  const p = (id: string, name: string, phone: string | null = null) => ({
    id,
    name,
    phone,
    branch: 'MRB Optical Clinic Pasay',
  });
  const j = (id: string, patient: string, stage: string) => ({
    id,
    patient,
    item: 'Frame and lenses',
    stage,
  });
  return {
    agenda: [],
    doctors: [],
    recalls: [],
    receipts: [
      {
        id: 'OR-12',
        patient: 'Owing Patient',
        items: 'Frame and lenses',
        amount: 1000,
        status: 'Partial',
        ageDays: 3,
      },
      {
        id: 'OR-14',
        patient: 'Moved Patient',
        items: 'Frame and lenses',
        amount: 800,
        status: 'Partial',
        ageDays: 3,
      },
    ],
    scans: [],
    stock: [],
    patients: [
      p('P-1', 'Ordered Patient'),
      p('P-2', 'Owing Patient', '+639170000002'),
      p('P-3', 'Paid Patient'),
      p('P-4', 'Moved Patient'),
    ],
    jobOrders: [
      j('JO-11', 'Ordered Patient', 'Ordered'),
      j('JO-12', 'Owing Patient', 'Ready'),
      j('JO-13', 'Paid Patient', 'Ready'),
      j('JO-14', 'Moved Patient', 'Ready'),
    ],
  };
});

const server = startFakeServer();

const renderPage = () =>
  renderWithProviders(<JobOrdersPage />, {
    user: fakeUser({
      role: 'staff',
      branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
    }),
  });
const column = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) });

describe('Job orders', () => {
  it('moves glasses to the lab and to ready, one step at a time', async () => {
    renderPage();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Send for processing, Ordered Patient' }),
    );
    const mark = await within(column('Processing')).findByRole('button', {
      name: 'Mark ready, Ordered Patient',
    });
    await userEvent.click(mark);
    expect(await within(column('Ready')).findByText('Ordered Patient')).toBeInTheDocument();
  });

  it('a failed board says so with Try again, never "0 orders"', async () => {
    server.use(http.get('*/api/job-orders', () => HttpResponse.json({}, { status: 500 })));
    renderPage();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(/0 orders/)).toBeNull();
  });

  it('says so when the order cannot be loaded, and leaves the buttons working', async () => {
    server.use(
      http.get('*/api/orders/:id', () =>
        HttpResponse.json(
          { error: { code: 'server_error', message: 'The server is down.' } },
          { status: 500 },
        ),
      ),
    );
    renderPage();
    const pickup = await screen.findByRole('button', { name: 'Hand over, Owing Patient' });
    await userEvent.click(pickup);
    await vi.waitFor(() => expect(currentToast()?.message).toBe('The server is down.'));
    expect(pickup).toBeEnabled();
    expect(pickup).toHaveTextContent('Hand over');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('hands over paid glasses, and takes the balance first when money is owed', async () => {
    renderPage();
    const ready = await screen.findByRole('button', { name: 'Hand over, Owing Patient' });
    expect(within(column('Ready')).getByText('₱500.00')).toBeInTheDocument();
    expect(
      within(column('Ready')).getByRole('link', { name: 'Call Owing Patient' }),
    ).toHaveAttribute('href', 'tel:+639170000002');
    // Hand over opens the order's payment, starting at the balance; paid, the glasses go and the
    // receipt opens.
    await userEvent.click(ready);
    const dialog = await screen.findByRole('dialog', { name: /^OR-12/ });
    expect(within(dialog).getByLabelText('Amount (₱)')).toHaveValue('500');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record payment' }));
    const receipt = await screen.findByRole('dialog', { name: 'Receipt OR-12' });
    await userEvent.click(within(receipt).getByRole('button', { name: 'Close' }));
    expect(await within(column('Picked up')).findByText('Owing Patient')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Hand over, Paid Patient' }));
    expect(await within(column('Picked up')).findByText('Paid Patient')).toBeInTheDocument();
  });

  it('keeps the receipt shut when the hand-over is refused after paying', async () => {
    server.use(
      http.post('*/api/job-orders/:id/release', () =>
        HttpResponse.json(
          { error: { code: 'invalid_status', message: 'This job order changed.' } },
          { status: 409 },
        ),
      ),
    );
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Hand over, Moved Patient' }));
    const dialog = await screen.findByRole('dialog', { name: /^OR-14/ });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record payment' }));
    await vi.waitFor(() => expect(currentToast()?.message).toBe('This job order changed.'));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(column('Ready')).getByText('Moved Patient')).toBeVisible();
  });
});
