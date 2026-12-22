import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { BranchSwitcher } from '@/app/Sidebar';
import { BillingPage } from '@/features/orders/BillingPage';
import { JobOrdersPage } from '@/features/orders/JobOrdersPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The fake server's orders come from these receipts.
vi.mock('@/mocks/demo', () => {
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
    stock: [
      { sku: 'FR-1', item: 'Round frame', category: 'Frames', qty: 0, min: 1 },
      { sku: 'FR-2', item: 'Square frame', category: 'Frames', qty: 3, min: 1 },
      { sku: 'FR-3', item: 'Polarized shades', category: 'Frames', qty: 2, min: 1 },
      { sku: 'LN-1', item: 'Single vision lens', category: 'Lenses', qty: 5, min: 1 },
      { sku: 'SO-1', item: 'Lens solution', category: 'Solutions', qty: 1, min: 1 },
    ],
    patients: [
      p('P-1', 'Owes Patient'),
      p('P-2', 'Paid Patient'),
      p('P-3', 'Half Patient'),
      p('P-4', 'Taguig Patient', 'MRB Optical Clinic Taguig'),
      p('P-5', 'Refund Patient'),
    ],
    receipts: [
      r('OR-1', 'Owes Patient', 4800, 'Unpaid'),
      r('OR-2', 'Paid Patient', 600, 'Paid'),
      r('OR-3', 'Half Patient', 3000, 'Partial'),
      r('OR-4', 'Taguig Patient', 900, 'Unpaid'),
      r('OR-5', 'Refund Patient', 1000, 'Partial'),
    ],
  };
});

const server = startFakeServer();

// Other items: picks the product from its kind's dropdown (one more each time).
const addItem = async (dialog: HTMLElement, kind: string, name: RegExp) => {
  const select = within(dialog).getByLabelText(kind);
  await userEvent.selectOptions(select, await within(select).findByRole('option', { name }));
};

const renderPage = () =>
  renderWithProviders(<BillingPage />, {
    user: fakeUser({
      role: 'staff',
      branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
    }),
  });

describe('Billing', () => {
  it("switching branch refetches, and never shows the other branch's orders while it loads", async () => {
    // Taguig's list is held until `release`, so the test sees the screen mid-switch.
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    server.use(
      http.get('*/api/orders', async ({ request }) => {
        if (new URL(request.url).searchParams.get('branchId') === 'b-taguig') await held;
      }),
    );
    renderWithProviders(
      <>
        <BranchSwitcher />
        <BillingPage />
      </>,
      {
        user: fakeUser({
          role: 'staff',
          branches: [
            { id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' },
            { id: 'b-taguig', code: 'TAGUIG', name: 'MRB Optical Clinic Taguig' },
          ],
        }),
      },
    );
    expect(await screen.findByRole('button', { name: 'Owes Patient' })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Branch' }), 'b-taguig');
    await vi.waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Owes Patient' })).toBeNull(),
    );
    release();
    expect(await screen.findByRole('button', { name: 'Taguig Patient' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Owes Patient' })).toBeNull();
  });

  it('lists what is still owed at this branch, and takes a GCash payment with its reference', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Half Patient' }));
    expect(screen.queryByRole('button', { name: 'Paid Patient' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Taguig Patient' })).toBeNull();

    const dialog = await screen.findByRole('dialog');
    // The amount starts at the balance: half of 3,000 was paid.
    expect(within(dialog).getByLabelText('Amount (₱)')).toHaveValue('1500');
    await userEvent.selectOptions(within(dialog).getByLabelText('Mode of payment'), 'GCash');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record payment' }));
    expect(
      await within(dialog).findByText('Enter the GCash reference number.'),
    ).toBeInTheDocument();

    await userEvent.type(within(dialog).getByLabelText('Reference no.'), '1234567');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record payment' }));
    // Fully paid: the window turns into the receipt, and the order leaves the Unpaid list.
    const receipt = await screen.findByRole('dialog', { name: /^Receipt OR-3/ });
    await userEvent.click(within(receipt).getByRole('button', { name: 'Close' }));
    await vi.waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Half Patient' })).toBeNull(),
    );

    // …and shows under Paid, with the order that was paid all along; owing ones stay out.
    await userEvent.click(screen.getByRole('button', { name: 'Paid' }));
    expect(await screen.findByRole('button', { name: 'Half Patient' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Paid Patient' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Owes Patient' })).toBeNull();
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

  it('makes an order step by step from the frame and lens dropdowns, with a down payment', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'New order' }));
    const dialog = await screen.findByRole('dialog');
    const pick = async (search: string, typed: string, name: RegExp) => {
      await userEvent.type(within(dialog).getByLabelText(search), typed);
      await userEvent.click(await within(dialog).findByRole('button', { name }));
    };
    const next = () => userEvent.click(within(dialog).getByRole('button', { name: 'Next' }));

    expect(within(dialog).getByRole('button', { name: 'Next' })).toBeDisabled();
    await pick('Search patients', 'Paid', /Paid Patient/);
    await next();
    // The frame dropdown lists frames only; what is out of stock cannot be picked.
    const frames = within(dialog).getByLabelText('Frame model');
    expect(await within(frames).findByRole('option', { name: /Square frame/ })).toBeEnabled();
    expect(within(frames).getByRole('option', { name: /Round frame/ })).toBeDisabled();
    expect(within(frames).queryByRole('option', { name: /Single vision lens/ })).toBeNull();
    // Shades have their own dropdown, out of the frames.
    expect(within(frames).queryByRole('option', { name: /Polarized shades/ })).toBeNull();
    const shades = within(dialog).getByLabelText('Shades model');
    expect(within(shades).getByRole('option', { name: /Polarized shades/ })).toBeEnabled();
    expect(within(shades).queryByRole('option', { name: /Square frame/ })).toBeNull();
    await userEvent.selectOptions(frames, 'FR-2');
    const lenses = within(dialog).getByLabelText('Lens type');
    await within(lenses).findByRole('option', { name: /Single vision lens/ });
    await userEvent.selectOptions(lenses, 'LN-1');
    await userEvent.click(within(dialog).getByLabelText('Photochromic'));
    await next();
    // A senior gets 20% of 4,000 filled in.
    await userEvent.selectOptions(within(dialog).getByLabelText('Type'), 'Senior');
    expect(within(dialog).getByLabelText('Discount (₱)')).toHaveValue('800');
    await userEvent.type(within(dialog).getByLabelText('ID number (optional)'), 'SC-12345');
    await next();
    expect(within(dialog).getByText('Total ₱3,200.00')).toBeInTheDocument();
    expect(within(dialog).getByText('Single vision lens, Photochromic')).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText('Amount (₱)'), '1000');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Save order' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Saved, with the down payment taken off the balance, and the discount type, its ID and the
    // lens options kept as fields of the order.
    await userEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(await screen.findAllByRole('button', { name: 'Paid Patient' })).toHaveLength(1);
    expect(screen.getByText('₱2,200.00')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Paid Patient' }));
    const saved = await screen.findByRole('dialog');
    expect(within(saved).getByText('Discount (Senior · SC-12345)')).toBeInTheDocument();
    expect(within(saved).getByText('Single vision lens (Photochromic)')).toBeInTheDocument();
    await userEvent.click(within(saved).getByRole('button', { name: 'Close' }));
  });

  it('keeps the form when stock runs short, and the fixed order is saved once, not twice', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'New order' }));
    const dialog = await screen.findByRole('dialog');
    const next = () => userEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    await userEvent.type(within(dialog).getByLabelText('Search patients'), 'Taguig');
    await userEvent.click(await within(dialog).findByRole('button', { name: /Taguig Patient/ }));
    await next();
    await next();
    // Other items: two solutions (one on the shelf), and the eye exam.
    await addItem(dialog, 'Solutions', /Lens solution/);
    await addItem(dialog, 'Solutions', /Lens solution/);
    await addItem(dialog, 'Services', /Eye exam/);
    await next();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save order' }));
    expect(
      await within(dialog).findByText('Not enough Lens solution in stock.'),
    ).toBeInTheDocument();

    await next();
    for (let i = 0; i < 2; i++)
      await userEvent.click(
        within(dialog).getAllByRole('button', { name: 'Remove Lens solution' })[0],
      );
    await next();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save order' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(screen.getByRole('button', { name: 'Today' }));
    expect(await screen.findAllByRole('button', { name: 'Taguig Patient' })).toHaveLength(1);
  });

  it('prints a receipt with the items, payments and balance', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Half Patient' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Print receipt' }),
    );
    const receipt = await screen.findByRole('dialog', { name: /Receipt/ });
    expect(within(receipt).getByText('Order receipt')).toBeInTheDocument();
    expect(within(receipt).getByText('Frame and lenses')).toBeInTheDocument();
    expect(within(receipt).getByText('This is not an official receipt.')).toBeInTheDocument();
    await userEvent.click(within(receipt).getByRole('button', { name: 'Print or save PDF' }));
    expect(print).toHaveBeenCalled();
  });

  it('finds an order that is not owing (here paid) by its number', async () => {
    renderPage();
    await screen.findByRole('button', { name: 'Half Patient' });
    expect(screen.queryByRole('button', { name: 'Paid Patient' })).toBeNull();
    await userEvent.type(screen.getByLabelText('Search patient or order'), 'OR-2');
    expect(await screen.findByRole('button', { name: 'Paid Patient' })).toBeInTheDocument();
  });

  it('keeps the senior 20% in step with the items, and offers Confirm on a leftover draft', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'New order' }));
    const dialog = await screen.findByRole('dialog');
    const next = () => userEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    await userEvent.type(within(dialog).getByLabelText('Search patients'), 'Owes');
    await userEvent.click(await within(dialog).findByRole('button', { name: /Owes Patient/ }));
    await next();
    await next();
    await addItem(dialog, 'Services', /Eye exam/);
    await userEvent.selectOptions(within(dialog).getByLabelText('Type'), 'Senior');
    expect(within(dialog).getByLabelText('Discount (₱)')).toHaveValue('100');
    // With two solutions, one more than the shelf has: 20% of 1,200.
    await addItem(dialog, 'Solutions', /Lens solution/);
    await addItem(dialog, 'Solutions', /Lens solution/);
    expect(within(dialog).getByLabelText('Discount (₱)')).toHaveValue('240');

    await next();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save order' }));
    await within(dialog).findByText('Not enough Lens solution in stock.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));

    // The draft stays in today's orders, to confirm once the stock is in.
    await userEvent.click(screen.getByRole('button', { name: 'Today' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Owes Patient' }));
    const bill = await screen.findByRole('dialog');
    // No lenses in it: no job order unless ticked.
    expect(
      within(bill).getByRole('checkbox', { name: /Send glasses to the lab/ }),
    ).not.toBeChecked();
    await userEvent.click(within(bill).getByRole('button', { name: 'Confirm order' }));
    expect(await within(bill).findByText('Not enough Lens solution in stock.')).toBeInTheDocument();
  });
  it('holds a discount or price the server would refuse, and shows a refused item on the review', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'New order' }));
    const dialog = await screen.findByRole('dialog');
    const next = within(dialog).getByRole('button', { name: 'Next' });
    await userEvent.type(within(dialog).getByLabelText('Search patients'), 'Owes');
    await userEvent.click(await within(dialog).findByRole('button', { name: /Owes Patient/ }));
    await userEvent.click(next);
    await userEvent.click(next);
    // A typed price past the server's cap cannot be added.
    await userEvent.type(within(dialog).getByLabelText('What was done'), 'Frame repair');
    await userEvent.type(within(dialog).getByLabelText('Amount (₱)'), '10000000');
    expect(within(dialog).getByText('Enter at most ₱9,999,999.99.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Add' })).toBeDisabled();

    await addItem(dialog, 'Services', /Eye exam/);
    await userEvent.selectOptions(within(dialog).getByLabelText('Type'), 'Senior');
    const discount = within(dialog).getByLabelText('Discount (₱)');
    for (const [typed, message] of [
      ['', /above 0/],
      ['-5', /0 or more/],
      ['1,000', /commas/],
      ['600', /more than the subtotal/],
    ] as const) {
      await userEvent.clear(discount);
      if (typed) await userEvent.type(discount, typed);
      expect(within(dialog).getByText(message)).toBeInTheDocument();
      expect(next).toBeDisabled();
    }
    await userEvent.clear(discount);
    await userEvent.type(discount, '100');
    expect(next).toBeEnabled();
    await userEvent.click(next);
    expect(within(dialog).getByText('−₱100.00')).toBeInTheDocument();

    // A refusal for an earlier step's field shows here, where the desk is.
    server.use(
      http.post('*/api/orders', () =>
        HttpResponse.json(
          {
            error: {
              code: 'validation_failed',
              message: 'Please check the highlighted fields.',
              fields: { items: 'List each product once and set its quantity.' },
            },
          },
          { status: 422 },
        ),
      ),
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save order' }));
    expect(
      await within(dialog).findByText('List each product once and set its quantity.'),
    ).toBeInTheDocument();
  });

  it('cancels a draft refused for stock when the order goes to another patient instead', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'New order' }));
    const dialog = await screen.findByRole('dialog');
    const next = () => userEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    await userEvent.type(within(dialog).getByLabelText('Search patients'), 'Half');
    await userEvent.click(await within(dialog).findByRole('button', { name: /Half Patient/ }));
    await next();
    await next();
    await addItem(dialog, 'Solutions', /Lens solution/);
    await addItem(dialog, 'Solutions', /Lens solution/);
    await next();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save order' }));
    await within(dialog).findByText('Not enough Lens solution in stock.');

    // Back to the patient (the refusal went back to Frame and lenses), and another one.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Back' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Change' }));
    await userEvent.type(within(dialog).getByLabelText('Search patients'), 'Paid');
    await userEvent.click(await within(dialog).findByRole('button', { name: /Paid Patient/ }));
    await next();
    await next();
    for (let i = 0; i < 2; i++)
      await userEvent.click(
        within(dialog).getAllByRole('button', { name: 'Remove Lens solution' })[0],
      );
    await addItem(dialog, 'Services', /Eye exam/);
    await next();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save order' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await userEvent.click(screen.getByRole('button', { name: 'Today' }));
    const halfs = await screen.findAllByRole('row', { name: /Half Patient/ });
    expect(halfs.at(-1)).toHaveTextContent('Cancelled');
  });
  it('takes salary deduction with the employee number, refunds part, then cancels refunding the rest', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Refund Patient' }));
    const order = await screen.findByRole('dialog', { name: /^OR-5/ });
    // Salary deduction asks for the company or employee number.
    await userEvent.selectOptions(
      within(order).getByLabelText('Mode of payment'),
      'Salary deduction',
    );
    expect(within(order).getByLabelText('Company or employee no.')).toBeInTheDocument();

    // Half of 1,000 was paid: give 200 back.
    await userEvent.click(within(order).getByRole('button', { name: 'Refund' }));
    const refund = screen.getAllByRole('dialog').at(-1)!;
    expect(within(refund).getByLabelText('Amount (₱)')).toHaveValue('500');
    await userEvent.clear(within(refund).getByLabelText('Amount (₱)'));
    await userEvent.type(within(refund).getByLabelText('Amount (₱)'), '200');
    await userEvent.type(within(refund).getByLabelText('Reason'), 'Lens coating not available');
    await userEvent.click(within(refund).getByRole('button', { name: 'Refund' }));
    expect(await within(order).findByText(/Lens coating not available/)).toBeInTheDocument();
    // In the Refunded total and the Refunds list; what was kept drops to 300.
    expect(within(order).getAllByText('−₱200.00')).toHaveLength(2);
    expect(within(order).getByText('₱300.00')).toBeInTheDocument();
    // A second refund starts from what is kept now, not from what was paid.
    await userEvent.click(within(order).getByRole('button', { name: 'Refund' }));
    const again = screen.getAllByRole('dialog').at(-1)!;
    expect(within(again).getByLabelText('Amount (₱)')).toHaveValue('300');
    await userEvent.click(within(again).getByRole('button', { name: 'Keep' }));

    // Cancelling refunds the ₱300.00 still kept; GCash needs its reference first.
    await userEvent.click(within(order).getByRole('button', { name: 'Cancel order' }));
    const cancel = screen.getAllByRole('dialog').at(-1)!;
    expect(within(cancel).getByText(/the ₱300.00 paid is refunded/)).toBeInTheDocument();
    await userEvent.type(within(cancel).getByLabelText('Reason'), 'Patient moved away');
    await userEvent.selectOptions(within(cancel).getByLabelText('Mode of payment'), 'GCash');
    await userEvent.click(within(cancel).getByRole('button', { name: 'Cancel order' }));
    expect(
      await within(cancel).findByText('Enter the GCash reference number.'),
    ).toBeInTheDocument();
    await userEvent.type(within(cancel).getByLabelText('Reference no.'), '7654321');
    await userEvent.click(within(cancel).getByRole('button', { name: 'Cancel order' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Found by its number, it says when it was cancelled.
    await userEvent.type(screen.getByLabelText('Search patient or order'), 'OR-5');
    await userEvent.click(await screen.findByRole('button', { name: 'Refund Patient' }));
    expect(await screen.findByRole('dialog', { name: /^OR-5/ })).toHaveAccessibleDescription(
      /^Refund Patient · Cancelled · \w{3} \d+$/,
    );
  });

  it('takes a typed line in Others, and a repair alone goes to the repair shop as a job order', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'New order' }));
    const dialog = await screen.findByRole('dialog');
    const next = () => userEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    await userEvent.type(within(dialog).getByLabelText('Search patients'), 'Taguig');
    await userEvent.click(await within(dialog).findByRole('button', { name: /Taguig Patient/ }));
    await next();
    await next();
    await addItem(dialog, 'Services', /Frame repair/);
    const add = within(dialog).getByRole('button', { name: 'Add' });
    await userEvent.type(within(dialog).getByLabelText('What was done'), 'Nose pad replaced');
    expect(add).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('Amount (₱)'), '150');
    await userEvent.click(add);
    expect(within(dialog).getByText('Nose pad replaced')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('What was done')).toHaveValue('');
    await next();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save order' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await userEvent.click(screen.getByRole('button', { name: 'Today' }));
    // The new order: Frame repair ₱300 and the typed ₱150.
    const row = await screen.findByRole('row', { name: /Taguig Patient.*₱450\.00/ });
    await userEvent.click(within(row).getByRole('button', { name: 'Taguig Patient' }));
    const bill = await screen.findByRole('dialog');
    expect(within(bill).getByText('Nose pad replaced')).toBeInTheDocument();
    expect(within(bill).getByText('Frame repair')).toBeInTheDocument();
    await userEvent.click(within(bill).getByRole('button', { name: 'Close' }));

    // On this branch's board (where the order was made, not the patient's home branch), as a
    // repair at an outside shop.
    cleanup();
    renderWithProviders(<JobOrdersPage />, {
      user: fakeUser({
        role: 'staff',
        branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
      }),
    });
    expect(await screen.findByText('Frame repair · Outside shop')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Send for processing, Taguig Patient' }),
    ).toBeInTheDocument();
  });
});
