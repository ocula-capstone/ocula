import { describe, expect, it } from 'vitest';
import { itemReady, seesCost, stockChange, stockLevel } from '@/features/inventory/rules';

describe('stock levels', () => {
  it('is out at zero, low at or below the reorder level, in stock above it', () => {
    expect(stockLevel(0, true)).toBe('Out of stock');
    expect(stockLevel(5, true)).toBe('Low');
    expect(stockLevel(6, false)).toBe('In stock');
  });
});

describe('stock changes', () => {
  it('sends a count only when it differs from the stock on hand and has a reason', () => {
    expect(stockChange('Count', 4, 'Broken', 5)).toEqual({
      kind: 'count',
      count: 4,
      reason: 'Broken',
    });
    expect(stockChange('Count', 5, 'Checked', 5)).toBeNull();
    expect(stockChange('Count', 4, 'no', 5)).toBeNull();
  });

  it('needs a quantity above 0, and a branch to transfer to', () => {
    expect(stockChange('Receive', 0, '', 5)).toBeNull();
    expect(stockChange('Transfer', 2, '', 5)).toBeNull();
    expect(stockChange('Transfer', 2, '', 5, { id: 'b2', name: 'Taguig' })).toMatchObject({
      kind: 'transfer',
      toBranch: 'Taguig',
    });
    expect(stockChange('Receive', null, '', 5)).toBeNull();
  });
});

describe('item form', () => {
  const item = { sku: 'FR-1', name: 'Round', price: '1500', stock: '' };
  it('needs an SKU, a name, a price in pesos, and a whole starting stock if any', () => {
    expect(itemReady(item)).toBe(true);
    expect(itemReady({ ...item, price: '1500.555' })).toBe(false);
    expect(itemReady({ ...item, stock: '2.5' })).toBe(false);
    expect(itemReady({ ...item, sku: ' ' })).toBe(false);
  });
});

it('the admin and doctors see what an item cost; staff do not', () => {
  const roles = ['admin', 'optometrist', 'staff', 'patient'] as const;
  expect(roles.map(seesCost)).toEqual([true, true, false, false]);
});
