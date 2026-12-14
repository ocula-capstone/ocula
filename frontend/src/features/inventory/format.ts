import type { MovementType } from '@/api/inventory';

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
