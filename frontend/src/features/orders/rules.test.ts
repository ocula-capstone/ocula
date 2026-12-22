import { describe, expect, it } from 'vitest';
import {
  buildOrder,
  isOrderNo,
  isShades,
  jobPlace,
  lawDiscount,
  orderMoney,
  orderTotals,
  paysFirst,
  type OrderDraft,
  reviewRows,
} from '@/features/orders/rules';
import { REPAIR_SHOP } from '@/api/orders';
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

describe('the new order', () => {
  const product = (id: string, name: string, category: ProductCategory, price: number) => ({
    id,
    name,
    category,
    price,
    inStock: null,
  });
  const frame = product('f1', 'Round frame', 'frame', 1500.15);
  const lens = product('l1', 'Single vision lens', 'lens', 2000);
  const draft = (over: Partial<OrderDraft> = {}): OrderDraft => ({
    patient: { id: 'p1', name: 'Ana Reyes' },
    branchId: 'b-pasay',
    frame,
    ownFrame: false,
    shades: null,
    lens,
    lensOptions: ['blue_cut'],
    extras: [],
    discountType: '',
    discountReference: '',
    typedDiscount: null,
    rxId: 'rx1',
    rx: { day: '2026-11-26', doctor: 'Dr. Jun Bueza' },
    ...over,
  });

  it('gives seniors and PWDs 20% of the items, rounded to the centavo, until the desk types one', () => {
    // 20% of 3,500.15 is 700.03.
    expect(buildOrder(draft({ discountType: 'senior' })).order.discount).toBe(700.03);
    expect(buildOrder(draft({ discountType: 'pwd', typedDiscount: '100' })).order.discount).toBe(
      100,
    );
    expect(buildOrder(draft({ discountType: 'senior' })).total).toBe(2800.12);
  });

  it('sends no discount without a discount type, whatever was typed', () => {
    const { order, total } = buildOrder(draft({ typedDiscount: '500', discountReference: 'X' }));
    expect(order).toMatchObject({ discount: 0, discountType: null, discountReference: null });
    expect(total).toBe(3500.15);
  });

  it('builds the items, prescription, job and notes the server needs', () => {
    expect(buildOrder(draft())).toMatchObject({
      order: {
        patientId: 'p1',
        branchId: 'b-pasay',
        prescriptionId: 'rx1',
        items: [
          { productId: 'f1', quantity: 1 },
          { productId: 'l1', quantity: 1, lensOptions: ['blue_cut'] },
        ],
        notes: null,
      },
      job: true,
      lab: null,
    });
    // Own frame, no lenses, a typed repair: no prescription, the repair shop.
    const repair = { ...product('typed-1', 'Frame repair', 'service', 300), typed: true };
    expect(buildOrder(draft({ ownFrame: true, lens: null, extras: [repair] }))).toMatchObject({
      order: {
        prescriptionId: null,
        items: [{ description: 'Frame repair', unitPrice: 300, quantity: 1 }],
        notes: 'Own frame (patient brought it)',
      },
      job: true,
      lab: REPAIR_SHOP,
    });
  });

  it('checks the discount as the server does, and a senior or PWD discount never drops to 0', () => {
    const problem = (over: Partial<OrderDraft>) => orderMoney(draft(over)).discountError;
    expect(problem({})).toBe('');
    expect(problem({ discountType: 'senior' })).toBe('');
    expect(problem({ discountType: 'promo', typedDiscount: '3500.15' })).toBe('');
    expect(problem({ discountType: 'promo', typedDiscount: 'abc' })).toMatch(/Enter an amount/);
    expect(problem({ discountType: 'promo', typedDiscount: '1,000' })).toMatch(/commas/);
    expect(problem({ discountType: 'promo', typedDiscount: '-5' })).toMatch(/0 or more/);
    expect(problem({ discountType: 'promo', typedDiscount: '3500.16' })).toBe(
      'The discount is more than the subtotal.',
    );
    // The server drops the type of a 0 discount, so a chosen type needs an amount.
    expect(problem({ discountType: 'senior', typedDiscount: '0' })).toMatch(/above 0/);
    expect(problem({ discountType: 'pwd', typedDiscount: '' })).toMatch(/above 0/);
  });

  it('never shows a negative discount in the review', () => {
    expect(reviewRows(draft({ discountType: 'promo', typedDiscount: '-5' })).at(-1)?.[1]).toBe(
      '−₱0.00',
    );
  });

  it('sends a product picked twice as one line of 2, as the server wants each product once', () => {
    const solution = product('s1', 'Lens solution', 'solution', 250);
    expect(buildOrder(draft({ lens: null, extras: [solution, solution] })).order.items).toEqual([
      { productId: 'f1', quantity: 1 },
      { productId: 's1', quantity: 2 },
    ]);
  });

  it('lists the review rows, leaving out the ones with nothing to say', () => {
    expect(reviewRows(draft({ discountType: 'senior', discountReference: ' 12345 ' }))).toEqual([
      ['Patient', 'Ana Reyes'],
      ['Frame', 'Round frame'],
      ['Lenses', 'Single vision lens, Blue cut'],
      ['Prescription', 'Nov 26 · Dr. Jun Bueza'],
      ['Discount (Senior · 12345)', '−₱700.03'],
    ]);
    expect(reviewRows(draft({ frame: null, lens: null }))).toEqual([
      ['Patient', 'Ana Reyes'],
      ['Frame', 'None'],
      ['Lenses', 'None'],
    ]);
  });
});
