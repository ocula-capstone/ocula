import { REPAIR_SHOP } from '@/api/jobOrders';
import type { NewOrder } from '@/api/orders';
import { DISCOUNT, LENS_OPTION } from '@/features/orders/format';
import { formatShortDate } from '@/lib/dates';
import { formatPeso, toCentavos } from '@/lib/money';
import type {
  Bill,
  DiscountType,
  JobOrder,
  LensOption,
  Prescription,
  ProductChoice,
} from '@/types/clinic';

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

// Does a saved order look like glasses to make (a job order for the lab)? Only lenses tell: shades
// and eyeglass frames are both 'frame' on the server, and plain shades are handed over at once. A
// frame alone (the patient's lenses fitted to it) is ticked by hand.
export const needsLab = (bill: Bill) =>
  bill.items.some((i) => i.category === 'lens' || isRepair(i));

// A repair (e.g. Frame repair): a service named so. It goes out to the repair shop and is tracked
// on Job orders like glasses. shortcut: found by name, until the server marks repair services.
export const isRepair = (p: Pick<ProductChoice, 'name' | 'category'>) =>
  p.category === 'service' && /repair/i.test(p.name);

// Where a job order's work goes: glasses (lenses, or an eyeglass frame the lenses are cut for) go
// to the lab (null), and one order has one job order, so glasses with a repair go there too. A
// repair with no glasses, or with plain shades (handed over at once), goes to the repair shop.
export const jobPlace = (items: Pick<ProductChoice, 'name' | 'category'>[]) =>
  items.some(isRepair) &&
  !items.some((i) => i.category === 'lens' || (i.category === 'frame' && !isShades(i)))
    ? REPAIR_SHOP
    : null;

// Glasses ready with money still owed: Picked up takes the payment first.
export const paysFirst = (j: JobOrder): j is JobOrder & { orderId: string } =>
  j.stage === 'Ready' && Boolean(j.balance) && Boolean(j.orderId);

// An order number as typed in a search: OR-000123, OR123 or 123.
export const isOrderNo = (q: string) => /^(or-?)?\d+$/i.test(q);

// Senior citizens and PWDs get 20% off by law; the desk can still change the amount.
export const lawDiscount = (subtotal: number) =>
  (Math.round(toCentavos(subtotal) * 0.2) / 100).toFixed(2).replace(/\.00$/, '');

// An order as the desk fills it in the New order window. `typedDiscount` null keeps the senior/PWD
// 20% following the items; `rx` is the prescription `rxId` names, once loaded.
export interface OrderDraft {
  patient: { id?: string; name: string } | null;
  branchId: string;
  frame: ProductChoice | null;
  ownFrame: boolean;
  shades: ProductChoice | null;
  lens: ProductChoice | null;
  lensOptions: LensOption[];
  extras: ProductChoice[];
  discountType: DiscountType | '';
  discountReference: string;
  typedDiscount: string | null;
  rxId: string;
  rx?: Pick<Prescription, 'day' | 'doctor'>;
}

// The items bought (a frame the patient brought is not), the discount as shown in its box, and the
// money: seniors and PWDs get the 20% the law gives, until the desk types another amount; with no
// discount type nothing is off.
export function orderMoney(d: OrderDraft) {
  const bought = d.ownFrame ? null : d.frame;
  const items = [bought, d.shades, d.lens, ...d.extras].filter((p): p is ProductChoice => !!p);
  const prices = items.map((p) => p.price);
  const lawful = d.discountType === 'senior' || d.discountType === 'pwd';
  const { subtotal } = orderTotals(prices, '');
  const discount = !d.discountType
    ? ''
    : (d.typedDiscount ?? (lawful ? lawDiscount(subtotal) : ''));
  const { discount: off, total } = orderTotals(prices, discount);
  return { bought, items, discount, subtotal, off, total };
}

// What Save order sends: the order, whether it makes a job order, and where that work goes.
export function buildOrder(d: OrderDraft) {
  const { bought, items, off, total } = orderMoney(d);
  const order: NewOrder = {
    patientId: d.patient?.id ?? '',
    branchId: d.branchId,
    prescriptionId: d.lens && d.rxId ? d.rxId : null,
    items: items.map((p) =>
      p.typed
        ? { description: p.name, unitPrice: p.price, quantity: 1 }
        : {
            productId: p.id,
            quantity: 1,
            ...(p === d.lens && d.lensOptions.length > 0 && { lensOptions: d.lensOptions }),
          },
    ),
    discount: d.discountType ? off : 0,
    discountType: d.discountType || null,
    discountReference: (d.discountType && d.discountReference.trim()) || null,
    // The one thing the server has no field for.
    notes: d.ownFrame ? 'Own frame (patient brought it)' : null,
  };
  // A frame (the lab cuts the lenses to fit it) or lenses, which also makes graded shades; or a
  // repair, which goes to the repair shop. Plain shades and other items are handed over at once.
  return {
    order,
    total,
    job: Boolean(bought || d.lens || items.some(isRepair)),
    lab: jobPlace(items),
  };
}

// The review step's rows; a row with nothing to say is left out.
export function reviewRows(d: OrderDraft): [string, string][] {
  const { off } = orderMoney(d);
  const rows: [string, string | null | undefined][] = [
    ['Patient', d.patient?.name],
    ['Frame', d.ownFrame ? 'Own frame' : (d.frame?.name ?? 'None')],
    ['Shades', d.shades?.name],
    [
      'Lenses',
      d.lens ? [d.lens.name, ...d.lensOptions.map((o) => LENS_OPTION[o])].join(', ') : 'None',
    ],
    [
      'Prescription',
      d.lens && d.rx && `${formatShortDate(d.rx.day)} · ${d.rx.doctor ?? 'Outside'}`,
    ],
    ['Other items', d.extras.map((p) => p.name).join(', ')],
    [
      d.discountType &&
        `Discount (${[DISCOUNT[d.discountType], d.discountReference.trim()].filter(Boolean).join(' · ')})`,
      d.discountType && `−${formatPeso(off)}`,
    ],
  ];
  return rows.filter((row): row is [string, string] => Boolean(row[1]));
}
