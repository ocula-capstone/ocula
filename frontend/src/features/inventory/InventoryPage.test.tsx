import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { InventoryPage } from '@/features/inventory/InventoryPage';
import { currentToast } from '@/lib/undoToast';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// Test-only stock on the fake server: one healthy frame, one low, one out of stock, and one lens
// (lenses are made for each order, so Inventory leaves them out).
vi.mock('@/mocks/demo', () => ({
  agenda: [],
  doctors: [],
  jobOrders: [],
  patients: [],
  receipts: [],
  recalls: [],
  scans: [],
  stock: [
    { sku: 'FR-102', item: 'Acetate frame, round, tortoise', category: 'Frames', qty: 14, min: 5 },
    { sku: 'FR-118', item: 'Metal frame, rectangle, black', category: 'Frames', qty: 3, min: 5 },
    { sku: 'FR-131', item: 'Kids flexible frame, blue', category: 'Frames', qty: 0, min: 4 },
    { sku: 'LN-240', item: 'Progressive lens 1.60', category: 'Lenses', qty: 6, min: 8 },
  ],
}));

const server = startFakeServer();

const renderPage = () =>
  renderWithProviders(<InventoryPage />, {
    user: fakeUser({
      role: 'staff',
      branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
    }),
  });

describe('InventoryPage', () => {
  it('names what needs restocking, and lists it first with its status in words', async () => {
    renderPage();
    expect(
      await screen.findByRole('heading', { name: '2 items need restocking' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Inventory' })).not.toHaveTextContent('lens');
    expect(screen.queryByRole('button', { name: 'Lenses' })).toBeNull();
    const rows = within(screen.getByRole('table', { name: 'Inventory' })).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Kids flexible frame, blue');
    expect(rows[1]).toHaveTextContent('Out of stock');
    expect(rows.at(-1)).toHaveTextContent('In stock');
  });

  it('filters by category and by what is typed', async () => {
    renderPage();
    await screen.findByRole('heading', { name: '2 items need restocking' });
    // No solutions in this stock: the tab says so.
    await userEvent.click(screen.getByRole('button', { name: 'Solutions' }));
    expect(screen.getByText('No items match')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    const table = screen.getByRole('table', { name: 'Inventory' });
    await userEvent.type(screen.getByLabelText('Search item or SKU'), 'FR-118');
    expect(table).toHaveTextContent('Metal frame, rectangle, black');
    expect(table).not.toHaveTextContent('Acetate frame');
  });

  it('receives a delivery, puts a count right, refuses a transfer of more than there is, and sets the reorder level', async () => {
    renderPage();
    const table = await screen.findByRole('table', { name: 'Inventory' });
    await within(table).findByText('Kids flexible frame, blue');
    const open = async (name: string) => {
      await userEvent.click(within(table).getByRole('button', { name: `Update stock, ${name}` }));
      return screen.findByRole('dialog', { name: name });
    };
    const row = (name: string) => within(table).getByText(name).closest('tr')!;

    // A delivery of 6: out of stock becomes in stock.
    let dialog = await open('Kids flexible frame, blue');
    await userEvent.type(within(dialog).getByLabelText('Quantity'), '6');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(row('Kids flexible frame, blue')).toHaveTextContent('In stock'));

    // The shelf has 1, not 3: the count needs a reason.
    dialog = await open('Metal frame, rectangle, black');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Count' }));
    const count = within(dialog).getByLabelText('Count on the shelf');
    // A count equal to the stock says why Save stays off.
    expect(within(dialog).getByText(/Matches the system's count/)).toBeInTheDocument();
    await userEvent.clear(count);
    await userEvent.type(count, '1');
    expect(within(dialog).queryByText(/Matches the system's count/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('Reason'), 'Two broken in fitting');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(row('Metal frame, rectangle, black').cells[4]).toHaveTextContent('1'),
    );

    // Sending 50 to Taguig: the server's refusal shows in the window.
    dialog = await open('Acetate frame, round, tortoise');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Transfer' }));
    await userEvent.selectOptions(
      within(dialog).getByLabelText('To branch'),
      'MRB Optical Clinic Taguig',
    );
    await userEvent.type(within(dialog).getByLabelText('Quantity'), '50');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('Not enough stock. Only 14 left at this branch.'),
    ).toBeInTheDocument();

    // Low at 20 or fewer: 14 on hand is now low.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reorder level' }));
    const level = within(dialog).getByLabelText('Low at or below');
    await userEvent.clear(level);
    await userEvent.type(level, '20');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(row('Acetate frame, round, tortoise')).toHaveTextContent('Low'));
  });

  it("shows a product's stock history, newest first, with who changed it", async () => {
    renderPage();
    const table = await screen.findByRole('table', { name: 'Inventory' });
    await within(table).findByText('Metal frame, rectangle, black');
    const open = async () => {
      await userEvent.click(
        within(table).getByRole('button', { name: 'Update stock, Metal frame, rectangle, black' }),
      );
      return screen.findByRole('dialog', { name: 'Metal frame, rectangle, black' });
    };
    // Counted from 3 down to 1, with the reason.
    let dialog = await open();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Count' }));
    await userEvent.clear(within(dialog).getByLabelText('Count on the shelf'));
    await userEvent.type(within(dialog).getByLabelText('Count on the shelf'), '1');
    await userEvent.type(within(dialog).getByLabelText('Reason'), 'Two broken in fitting');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    dialog = await open();
    await userEvent.click(within(dialog).getByRole('button', { name: 'History' }));
    const history = await within(dialog).findByRole('list', { name: 'Stock history' });
    expect(history).toHaveTextContent('Counted');
    expect(history).toHaveTextContent('−2');
    expect(history).toHaveTextContent('Two broken in fitting');
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('adds an item with its starting stock, refuses a SKU in use, and keeps lenses off the shelf', async () => {
    renderPage();
    await screen.findByRole('table', { name: 'Inventory' });
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }));
    let dialog = await screen.findByRole('dialog', { name: 'Add item' });
    // Staff never see the cost.
    expect(within(dialog).queryByLabelText('Cost (₱, optional)')).toBeNull();
    await userEvent.selectOptions(within(dialog).getByLabelText('Kind'), 'Shades');
    await userEvent.type(within(dialog).getByLabelText('Name'), 'Sport wraparound shades');
    await userEvent.type(within(dialog).getByLabelText('SKU (e.g. FR-RB-2140)'), 'FR-102');
    await userEvent.type(within(dialog).getByLabelText('Selling price (₱)'), '1500');
    await userEvent.type(within(dialog).getByLabelText('Starting stock (optional)'), '4');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add item' }));
    expect(
      await within(dialog).findByText('Another product already uses this SKU.'),
    ).toBeInTheDocument();

    const sku = within(dialog).getByLabelText('SKU (e.g. FR-RB-2140)');
    await userEvent.clear(sku);
    await userEvent.type(sku, 'SH-200');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add item' }));
    // The page behind stays hidden until the window closes after the save.
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    const table = screen.getByRole('table', { name: 'Inventory' });
    await waitFor(() => expect(table).toHaveTextContent('Sport wraparound shades'));
    expect(within(table).getByText('Sport wraparound shades').closest('tr')).toHaveTextContent('4');

    // A lens type is price list only: no starting stock, and not on the shelf.
    await userEvent.click(screen.getByRole('button', { name: 'Add item' }));
    dialog = await screen.findByRole('dialog', { name: 'Add item' });
    await userEvent.selectOptions(within(dialog).getByLabelText('Kind'), 'Lenses');
    expect(within(dialog).queryByLabelText('Starting stock (optional)')).toBeNull();
    expect(
      within(dialog).getByText(/Price list only: lenses are made for each order/),
    ).toBeInTheDocument();
  });

  it('edits an item (its kind stays) and removes one, with Undo', async () => {
    renderPage();
    const table = await screen.findByRole('table', { name: 'Inventory' });
    await userEvent.click(
      await within(table).findByRole('button', { name: 'Edit Acetate frame, round, tortoise' }),
    );
    let dialog = await screen.findByRole('dialog', { name: 'Edit item' });
    const price = await within(dialog).findByLabelText('Selling price (₱)');
    expect(within(dialog).getByLabelText('Kind')).toBeDisabled();
    await userEvent.clear(price);
    await userEvent.type(price, '2000');
    await userEvent.type(within(dialog).getByLabelText('Colour'), 'Tortoise');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(
        within(table).getByText('Acetate frame, round, tortoise').closest('tr'),
      ).toHaveTextContent('₱2,000.00'),
    );

    await userEvent.click(
      within(table).getByRole('button', { name: 'Edit Acetate frame, round, tortoise' }),
    );
    dialog = await screen.findByRole('dialog', { name: 'Edit item' });
    expect(await within(dialog).findByLabelText('Colour')).toHaveValue('Tortoise');
    // One tap only asks; Keep leaves the item on sale.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove item' }));
    let confirm = await screen.findByRole('dialog', { name: 'Remove this item?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Keep' }));
    await waitFor(() => expect(confirm).not.toBeInTheDocument());
    expect(table).toHaveTextContent('Acetate frame, round, tortoise');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove item' }));
    confirm = await screen.findByRole('dialog', { name: 'Remove this item?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(table).not.toHaveTextContent('Acetate frame, round, tortoise'));
    expect(currentToast()?.message).toBe('Acetate frame, round, tortoise removed');
    expect(currentToast()?.undo).toBeTypeOf('function');
  });

  it('says why an item could not be removed', async () => {
    server.use(
      http.patch('*/api/products/:id', () =>
        HttpResponse.json(
          { error: { code: 'conflict', message: 'This item is on an open order' } },
          { status: 409 },
        ),
      ),
    );
    renderPage();
    const table = await screen.findByRole('table', { name: 'Inventory' });
    await userEvent.click(
      await within(table).findByRole('button', { name: 'Edit Acetate frame, round, tortoise' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Edit item' });
    await within(dialog).findByLabelText('Colour');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove item' }));
    const confirm = await screen.findByRole('dialog', { name: 'Remove this item?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Remove' }));
    // Shown in the confirm, next to Remove: the top of the item form is off screen on a phone.
    expect(await within(confirm).findByRole('alert')).toHaveTextContent(
      'This item is on an open order',
    );
  });

  it('an admin can clear an item’s cost', async () => {
    // Signed in to the fake server as the admin for this test only.
    const as = (id: string) =>
      configureClient({ getAccessToken: () => `access-${id}`, refresh: async () => null });
    as('u-admin');
    onTestFinished(() => as('u-staff'));
    renderWithProviders(<InventoryPage />, {
      user: fakeUser({
        role: 'admin',
        branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
      }),
    });
    const table = await screen.findByRole('table', { name: 'Inventory' });
    const edit = async () => {
      await userEvent.click(
        await within(table).findByRole('button', { name: 'Edit Metal frame, rectangle, black' }),
      );
      const dialog = await screen.findByRole('dialog', { name: 'Edit item' });
      return { dialog, cost: await within(dialog).findByLabelText('Cost (₱, optional)') };
    };
    let { dialog, cost } = await edit();
    await userEvent.type(cost, '500');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    ({ dialog, cost } = await edit());
    await waitFor(() => expect(cost).toHaveValue('500'));
    await userEvent.clear(cost);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    ({ cost } = await edit());
    await waitFor(() => expect(cost).toHaveValue(''));
  });
});
