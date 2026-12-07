import { describe, expect, it } from 'vitest';
import { needsRestock, stockLevel } from '@/features/inventory/rules';
import type { StockItem } from '@/types/clinic';

const item = (sku: string, qty: number, min = 5): StockItem => ({
  sku,
  item: `Item ${sku}`,
  category: 'Frames',
  qty,
  min,
});

describe('stock levels', () => {
  it('is out at zero, low at or below the minimum, in stock above it', () => {
    expect(stockLevel(item('a', 0))).toBe('Out of stock');
    expect(stockLevel(item('b', 5))).toBe('Low');
    expect(stockLevel(item('c', 6))).toBe('In stock');
  });

  it('lists the low and empty items to reorder', () => {
    const items = [item('a', 0), item('b', 5), item('c', 6)];
    expect(needsRestock(items).map((i) => i.sku)).toEqual(['a', 'b']);
  });
});
