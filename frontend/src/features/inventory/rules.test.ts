import { describe, expect, it } from 'vitest';
import { stockLevel } from '@/features/inventory/rules';

describe('stock levels', () => {
  it('is out at zero, low at or below the reorder level, in stock above it', () => {
    expect(stockLevel(0, true)).toBe('Out of stock');
    expect(stockLevel(5, true)).toBe('Low');
    expect(stockLevel(6, false)).toBe('In stock');
  });
});
