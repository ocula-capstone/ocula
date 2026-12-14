import { toCentavos } from '@/lib/money';
import type { Bill, JobOrder, ProductChoice } from '@/types/clinic';

// An order's money, worked out in centavos so the pesos add up exactly, and the rules for what goes
// where on an order.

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

// Shades: the shades category, or a frame named "… shades" / "… sunglasses" (filed before the
// category existed). shortcut: drop the name rule once every shade is moved to the category.
export const isShades = (p: Pick<ProductChoice, 'name' | 'category'>) =>
  p.category === 'shades' || (p.category === 'frame' && /shades|sunglass/i.test(p.name));

// Frames, shades and lenses are picked in New order's Frame and lenses step (so lenses always make
// a job order); the Other items search leaves them out.
export const isOtherItem = (p: ProductChoice) =>
  p.category !== 'frame' && p.category !== 'shades' && p.category !== 'lens';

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
