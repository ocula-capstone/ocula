import { describe, expect, it } from 'vitest';
import { lawDiscount, orderNotes, orderTotals } from '@/features/orders/rules';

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

describe('orderNotes', () => {
  it('writes one line per choice, and nothing when there is none', () => {
    expect(
      orderNotes({ ownFrame: true, lensOptions: ['Photochromic', 'Anti-UV'], discountType: 'PWD' }),
    ).toBe('Own frame (patient brought it)\nLens: Photochromic, Anti-UV\nDiscount: PWD');
    expect(orderNotes({ ownFrame: false, lensOptions: [], discountType: '' })).toBeNull();
  });
});
