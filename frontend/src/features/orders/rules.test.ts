import { describe, expect, it } from 'vitest';
import {
  isOrderNo,
  isShades,
  jobPlace,
  lawDiscount,
  orderTotals,
  paysFirst,
} from '@/features/orders/rules';
import type { ProductCategory } from '@/types/clinic';

describe('order money', () => {
  it('adds exactly in centavos, and takes the discount off the whole order', () => {
    expect(orderTotals([0.1, 0.2], '').subtotal).toBe(0.3);
    expect(orderTotals([2500, 1500.3], '500.30')).toEqual({
      subtotal: 4000.3,
      discount: 500.3,
      total: 3500,
    });
  });

  it('never goes below zero, and ignores a discount still being typed', () => {
    expect(orderTotals([2500], '99999').total).toBe(0);
    expect(orderTotals([2500], '1.').total).toBe(2500);
    // Letters are no amount: nothing off, and nothing else sent to the server.
    expect(orderTotals([2500], 'abc')).toEqual({ subtotal: 2500, discount: 0, total: 2500 });
  });

  it('gives seniors and PWDs 20%, to the centavo', () => {
    expect(lawDiscount(4000)).toBe('800');
    expect(lawDiscount(1234.56)).toBe('246.91');
  });
});

describe('order and product rules', () => {
  it('sends a repair alone to the repair shop; glasses with a repair go to the lab', () => {
    const repair = { name: 'Frame repair', category: 'service' as const };
    const exam = { name: 'Eye exam', category: 'service' as const };
    const lens = { name: 'Single vision lens', category: 'lens' as const };
    expect(jobPlace([repair, exam])).toBe('Repair shop');
    expect(jobPlace([repair, lens])).toBeNull();
    expect(jobPlace([exam])).toBeNull();
    // Plain shades are handed over at once, so the repair still goes to the shop.
    expect(jobPlace([repair, { name: 'Aviator shades', category: 'frame' }])).toBe('Repair shop');
    expect(jobPlace([repair, { name: 'Round frame', category: 'frame' }])).toBeNull();
  });

  it('reads OR-000123, OR123 and 123 as an order number, and a name as not one', () => {
    expect(['OR-000123', 'or123', '123'].map(isOrderNo)).toEqual([true, true, true]);
    expect(['Ana', 'OR-', ''].map(isOrderNo)).toEqual([false, false, false]);
  });

  it('tells shades by name, and keeps frames and lenses out of Other items', () => {
    const p = (name: string, category: ProductCategory) => ({
      id: name,
      name,
      category,
      price: 1,
      inStock: 1,
    });
    expect(isShades(p('Polarized shades', 'frame'))).toBe(true);
    expect(isShades(p('Round frame', 'frame'))).toBe(false);
    // The shades category, whatever the name; a frame named shades counts until it is moved.
    expect(isShades(p('Ray Classic', 'shades'))).toBe(true);
  });

  it('takes the payment first only for glasses ready with money owed', () => {
    const j = (stage: 'Ready' | 'In lab', balance: number) => ({
      id: 'j',
      patient: 'Ana',
      item: 'JO-1',
      stage,
      balance,
      orderId: 'o1',
    });
    expect(paysFirst(j('Ready', 500))).toBe(true);
    expect(paysFirst(j('Ready', 0))).toBe(false);
    expect(paysFirst(j('In lab', 500))).toBe(false);
  });
});
