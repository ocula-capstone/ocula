import type { Role } from '@/types/auth';
import { isAmount } from '@/lib/money';
import type { ProductCategory, StockRow } from '@/types/clinic';
import type { MovementType } from '@/api/inventory';

type StockLevel = 'In stock' | 'Low' | 'Out of stock';

// How much is left: none, at or below the reorder level (low), or enough.
export const stockLevel = (quantity: number, low: boolean): StockLevel =>
  quantity === 0 ? 'Out of stock' : low ? 'Low' : 'In stock';

// What has no shelf stock: services, and lenses (bought or made for each patient's order). They
// are price-list entries only.
export const keepsStock = (category: ProductCategory) =>
  category !== 'service' && category !== 'lens';

// One change to a row's stock: a delivery received, the shelf counted (the change is the count
// less what the system has), stock sent to another branch, or a new reorder level.
export type StockChange =
  | { kind: 'receive'; quantity: number; reason: string }
  | { kind: 'count'; count: number; reason: string }
  | { kind: 'transfer'; toBranchId: string; toBranch: string; quantity: number; reason: string }
  | { kind: 'reorder'; reorderLevel: number };

// A whole number typed in a box, or null while it is not one yet.
export const wholeOf = (typed: string) => (/^\d+$/.test(typed.trim()) ? Number(typed) : null);

// What a tab of Update stock would send, or null while something it needs is missing. A count
// equal to the stock on hand is no change (the server refuses 0), and a count needs a reason.
export function stockChange(
  tab: string,
  n: number | null,
  reason: string,
  onHand: number,
  to?: { id: string; name: string },
): StockChange | null {
  const note = reason.trim();
  if (n === null) return null;
  if (tab === 'Receive') return n > 0 ? { kind: 'receive', quantity: n, reason: note } : null;
  if (tab === 'Count')
    return n !== onHand && note.length >= 3 ? { kind: 'count', count: n, reason: note } : null;
  if (tab === 'Transfer')
    return n > 0 && to
      ? { kind: 'transfer', toBranchId: to.id, toBranch: to.name, quantity: n, reason: note }
      : null;
  return tab === 'Reorder level' ? { kind: 'reorder', reorderLevel: n } : null;
}

// Add or Edit item can save: an SKU, a name of 2 or more letters, a price in pesos, and a starting
// stock that is blank or a whole number.
export const itemReady = (t: { sku: string; name: string; price: string; stock: string }) =>
  t.sku.trim() !== '' &&
  t.name.trim().length >= 2 &&
  isAmount(t.price) &&
  (t.stock.trim() === '' || wholeOf(t.stock) !== null);

// The admin and doctors see what an item cost the clinic; staff and patients do not.
export const seesCost = (role: Role | undefined) => role === 'admin' || role === 'optometrist';

// The toast once a stock change is saved.
export const stockChangeWords = (row: StockRow, c: StockChange) =>
  c.kind === 'receive'
    ? `${c.quantity} × ${row.name} received`
    : c.kind === 'count'
      ? `${row.name} counted: ${c.count}`
      : c.kind === 'transfer'
        ? `${c.quantity} × ${row.name} sent to ${c.toBranch}`
        : `${row.name} is low at ${c.reorderLevel} or fewer`;

// How the stock history says each change.
export const MOVEMENT: Record<MovementType, string> = {
  receive: 'Received',
  sale: 'Sold',
  adjustment: 'Counted',
  return: 'Returned',
  transfer_in: 'From the other branch',
  transfer_out: 'To the other branch',
};

// "+6", "−2".
export const changeWords = (n: number) => `${n > 0 ? '+' : '−'}${Math.abs(n)}`;
