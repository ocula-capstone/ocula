import { toCentavos } from '@/lib/money';
import type { Bill, JobOrder, ProductChoice } from '@/types/clinic';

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

// Shades are frames on the server (no category of their own), told apart by name. shortcut: a
// product must be named "… shades" or "… sunglasses"; use a real category once the server has one.
export const isShades = (p: ProductChoice) => /shades|sunglass/i.test(p.name);

// Frames, shades and lenses are picked in New order's Frame and lenses step (so lenses always make
// a job order); the Other items search leaves them out.
export const isOtherItem = (p: ProductChoice) => p.category !== 'frame' && p.category !== 'lens';

// Does a saved order look like glasses to make (a job order for the lab)? Only lenses tell: shades
// and eyeglass frames are both 'frame' on the server, and plain shades are handed over at once. A
// frame alone (the patient's lenses fitted to it) is ticked by hand.
export const needsLab = (bill: Bill) => bill.items.some((i) => i.category === 'lens');

// Glasses ready with money still owed: Picked up takes the payment first.
export const paysFirst = (j: JobOrder): j is JobOrder & { orderId: string } =>
  j.stage === 'Ready' && Boolean(j.balance) && Boolean(j.orderId);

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
