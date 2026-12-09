import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BillingPage } from '@/features/orders/BillingPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The fake server's orders come from these receipts and stay changed for the whole file, so the
// tests run in order.
vi.mock('@/mocks/samples', () => {
  const p = (id: string, name: string, branch = 'MRB Optical Clinic Pasay') => ({
    id,
    name,
    phone: null,
    lastVisit: null,
    nextRecall: null,
    branch,
    balance: 0,
  });
  const r = (id: string, patient: string, amount: number, status: string) => ({
    id,
    patient,
    items: 'Frame and lenses',
    amount,
    status,
    ageDays: 3,
  });
  return {
    agenda: [],
    doctors: [],
    jobOrders: [],
    recalls: [],
    scans: [],
    patients: [
      p('P-1', 'Owes Patient'),
      p('P-2', 'Paid Patient'),
      p('P-3', 'Half Patient'),
      p('P-4', 'Taguig Patient', 'MRB Optical Clinic Taguig'),
    ],
    receipts: [
      r('OR-1', 'Owes Patient', 4800, 'Unpaid'),
      r('OR-2', 'Paid Patient', 600, 'Paid'),
      r('OR-3', 'Half Patient', 3000, 'Partial'),
      r('OR-4', 'Taguig Patient', 900, 'Unpaid'),
    ],
  };
});

startFakeServer();

const renderPage = () =>
  renderWithProviders(<BillingPage />, {
    user: fakeUser({
      role: 'staff',
      branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
    }),
  });

describe('Billing', () => {
  it('lists what is still owed at this branch, and takes a GCash payment with its reference', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Half Patient' }));
    expect(screen.queryByRole('button', { name: 'Paid Patient' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Taguig Patient' })).toBeNull();

    const dialog = await screen.findByRole('dialog');
    // The amount starts at the balance: half of 3,000 was paid.
    expect(within(dialog).getByLabelText('Amount (₱)')).toHaveValue('1500');
    await userEvent.selectOptions(within(dialog).getByLabelText('Paid by'), 'GCash');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record payment' }));
    expect(await within(dialog).findByText('Enter the reference number.')).toBeInTheDocument();

    await userEvent.type(within(dialog).getByLabelText('Reference no.'), '1234567');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record payment' }));
    // Fully paid, it leaves the Unpaid list.
    await vi.waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Half Patient' })).toBeNull(),
    );
  });

  it('cancels an order with no payment, with a reason', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Owes Patient' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel order' }),
    );
    const confirm = screen.getAllByRole('dialog').at(-1)!;
    const go = within(confirm).getByRole('button', { name: 'Cancel order' });
    expect(go).toBeDisabled();
    await userEvent.type(within(confirm).getByLabelText('Reason'), 'Patient changed their mind');
    await userEvent.click(go);
    await vi.waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Owes Patient' })).toBeNull(),
    );
  });
});
