import { toCentavos } from '@/lib/money';

// An order's money, worked out in centavos so the pesos add up exactly, and the notes that carry
// what the server has no field for yet.

// The lens choices the desk ticks (task #77): not stock items, written on the order for the lab.
export const LENS_OPTIONS = [
  'Photochromic',
  'Transition',
  'Anti-radiation (blue light)',
  'Anti-UV',
  'Reading',
  'Double vista',
];

export const DISCOUNT_TYPES = ['Senior', 'PWD', 'Promo', 'Other'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

// What a typed amount is worth in centavos; text that is not an amount yet ("1.", "abc") is 0.
const centavosOf = (typed: string) => {
  try {
    return toCentavos(typed || 0);
  } catch {
    return 0;
  }
};

// The subtotal, the discount as typed (text that is not an amount is 0) and the total after it
// (never below zero), in pesos.
export function orderTotals(prices: number[], discount: string) {
  const subtotal = prices.reduce((sum, p) => sum + toCentavos(p), 0);
  const off = centavosOf(discount);
  return {
    subtotal: subtotal / 100,
    discount: off / 100,
    total: Math.max(0, subtotal - off) / 100,
  };
}

// An order number as typed in a search: OR-000123, OR123 or 123.
export const isOrderNo = (q: string) => /^(or-?)?\d+$/i.test(q);

// Senior citizens and PWDs get 20% off by law; the desk can still change the amount.
export const lawDiscount = (subtotal: number) =>
  (Math.round(toCentavos(subtotal) * 0.2) / 100).toFixed(2).replace(/\.00$/, '');

// One line per choice the server cannot store yet, e.g. "Lens: Photochromic, Anti-UV".
// shortcut: notes until the server has fields for lens options and discount type (questions for
// Renz); then send them as fields and drop this.
export function orderNotes(o: {
  ownFrame: boolean;
  lensOptions: string[];
  discountType: DiscountType | '';
}): string | null {
  const lines = [
    o.ownFrame && 'Own frame (patient brought it)',
    o.lensOptions.length > 0 && `Lens: ${o.lensOptions.join(', ')}`,
    o.discountType && `Discount: ${o.discountType}`,
  ].filter(Boolean);
  return lines.length ? lines.join('\n') : null;
}
