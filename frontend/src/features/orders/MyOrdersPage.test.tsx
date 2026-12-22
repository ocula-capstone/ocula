import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MyOrdersPage } from '@/features/orders/MyOrdersPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The fake server's orders come from these receipts; the signed-in patient is the demo login
// (patient P-001013), so only that patient's order is listed.
vi.mock('@/mocks/samples', () => {
  const p = (id: string, name: string) => ({
    id,
    name,
    phone: null,
    lastVisit: null,
    nextRecall: null,
    branch: 'MRB Optical Clinic Pasay',
    balance: 0,
  });
  return {
    agenda: [],
    doctors: [],
    jobOrders: [],
    recalls: [],
    scans: [],
    stock: [],
    patients: [p('P-001013', 'Pat Patient'), p('P-2', 'Someone Else')],
    receipts: [
      {
        id: 'OR-7',
        patient: 'Pat Patient',
        items: 'Frame and lenses',
        amount: 3000,
        status: 'Partial',
        ageDays: 2,
      },
      {
        id: 'OR-8',
        patient: 'Someone Else',
        items: 'Solution',
        amount: 450,
        status: 'Paid',
        ageDays: 1,
      },
    ],
  };
});

startFakeServer('u-patient');

describe('My orders', () => {
  it("lists only the patient's own orders with the balance, and opens the receipt", async () => {
    renderWithProviders(<MyOrdersPage />, {
      user: fakeUser({ id: 'u-patient', role: 'patient' }),
    });
    const order = (await screen.findByRole('heading', { name: 'OR-7' })).closest('li')!;
    expect(screen.queryByRole('heading', { name: 'OR-8' })).toBeNull();
    // Half of 3,000 paid.
    expect(within(order).getAllByText('₱1,500.00')).toHaveLength(2);

    await userEvent.click(within(order).getByRole('button', { name: /View receipt/ }));
    const receipt = await screen.findByRole('dialog', { name: /Receipt/ });
    expect(within(receipt).getByText('Frame and lenses')).toBeInTheDocument();
    // The heading names the branch the order was made at.
    expect(
      await within(receipt).findByRole('heading', { name: 'MRB Optical Clinic Pasay' }),
    ).toBeInTheDocument();
  });
});
