import type { MovementType } from '@/api/inventory';
import type { StockChange } from '@/features/inventory/rules';
import type { StockRow } from '@/types/clinic';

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
