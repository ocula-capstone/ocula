import { REPAIR_SHOP } from '@/api/orders';
import type { NewOrder } from '@/api/orders';
import { amountError, formatPeso, isAmount, toCentavos } from '@/lib/money';
import type {
  Bill,
  DiscountType,
  JobOrder,
  LensOption,
  Prescription,
  ProductChoice,
  JobStage,
} from '@/types/clinic';
import { daysAgo, formatShortDate, manilaDayKey } from '@/lib/dates';
import { METHOD } from '@/lib/format';

// An order's money, worked out in centavos so the pesos add up exactly, and the rules for what goes
// where on an order.

// What a typed amount is worth in centavos; text that is not an amount yet ("1.", "abc", "-5") is 0.
const centavosOf = (typed: string) => (isAmount(typed) ? toCentavos(typed.trim()) : 0);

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
const isRepair = (p: Pick<ProductChoice, 'name' | 'category'>) =>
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
// discount type nothing is off. `discountError` holds the order back as the server would refuse it.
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
  const discountError = !d.discountType
    ? ''
    : amountError(discount) ||
      (off > subtotal
        ? 'The discount is more than the subtotal.'
        : // The server drops the type of a 0 discount, so a chosen type needs an amount.
          off === 0
          ? 'Type a discount above 0, or choose No discount.'
          : '');
  return { bought, items, discount, subtotal, off, total, discountError };
}

// What Save order sends: the order, whether it makes a job order, and where that work goes.
export function buildOrder(d: OrderDraft) {
  const { bought, items, off, total } = orderMoney(d);
  // The server takes each product once: one picked twice is one line of 2.
  const count = (id: string) => items.filter((p) => p.id === id).length;
  const order: NewOrder = {
    patientId: d.patient?.id ?? '',
    branchId: d.branchId,
    prescriptionId: d.lens && d.rxId ? d.rxId : null,
    items: [...new Map(items.map((p) => [p.id, p])).values()].map((p) =>
      p.typed
        ? { description: p.name, unitPrice: p.price, quantity: 1 }
        : {
            productId: p.id,
            quantity: count(p.id),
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

// How Billing and the job-order board say things.

export const DISCOUNT: Record<DiscountType, string> = {
  senior: 'Senior',
  pwd: 'PWD',
  promo: 'Promo',
  other: 'Other',
};

// The lens type and options, in the order New order lists them.
export const LENS_OPTION: Record<LensOption, string> = {
  single_vision: 'Single vision',
  double_vista: 'Double vista',
  progressive: 'Progressive',
  reading: 'Reading',
  photochromic: 'Photochromic',
  transition: 'Transition',
  anti_radiation: 'Anti-radiation',
  anti_uv: 'Anti-UV',
  blue_cut: 'Blue cut',
};

// "Discount (Senior · ID 1234)": the type and, when given, the ID or promo code.
export const discountWords = (b: Pick<Bill, 'discountType' | 'discountReference'>) =>
  `Discount${b.discountType ? ` (${[DISCOUNT[b.discountType], b.discountReference].filter(Boolean).join(' · ')})` : ''}`;

// An order line: "2 × Lens solution", or "Single vision lens (Photochromic, Anti-UV)".
export const itemWords = (item: Bill['items'][number]) =>
  `${item.quantity > 1 ? `${item.quantity} × ` : ''}${item.name}${
    item.lensOptions.length ? ` (${item.lensOptions.map((o) => LENS_OPTION[o]).join(', ')})` : ''
  }`;

// A payment: "Dec 14 · GCash 1234567".
export const paymentWords = (p: Bill['payments'][number]) =>
  `${formatShortDate(p.day)} · ${METHOD[p.method]}${p.reference ? ` ${p.reference}` : ''}`;

// "3 in stock", "out of stock", "made to order" for lenses, or "service" (the eye exam).
export const stockWords = (p: ProductChoice) =>
  p.inStock === null
    ? p.category === 'lens'
      ? 'made to order'
      : 'service'
    : p.inStock === 0
      ? 'out of stock'
      : `${p.inStock} in stock`;

// The New order window's steps, as the booking window has them.
export const ORDER_STEPS = [
  { title: 'Patient', hint: 'Who the order is for.' },
  {
    title: 'Frame and lenses',
    hint: 'Frame, shades and lenses: pick each, or skip what is not needed.',
  },
  {
    title: 'Other items and discount',
    hint: 'Contact lenses, solution or another item; then any discount.',
  },
  { title: 'Review and pay', hint: 'Check the order, take a down payment if any, then save.' },
];

// A job-order card's one button, and the toast once done. Picked up is the end.
export const JOB_NEXT: Partial<Record<JobOrder['stage'], { label: string; done: string }>> = {
  Ordered: { label: 'Send for processing', done: 'sent for processing' },
  'In lab': { label: 'Mark ready', done: 'ready for pickup' },
  Ready: { label: 'Hand over', done: 'handed over' },
};

// The board's column titles.
export const STAGE_TITLE: Record<JobStage, string> = {
  Ordered: 'Ordered',
  'In lab': 'Processing',
  Ready: 'Ready for pickup',
  'Picked up': 'Picked up',
};

// What a card is: glasses, or a frame repair (at the repair shop while it is out).
export const jobKindWords = (j: JobOrder) =>
  !j.repair
    ? 'Eyeglasses'
    : j.stage === 'In lab'
      ? 'Frame repair · At the repair shop'
      : 'Frame repair · Outside shop';

// A card's time line: when it was ordered, sent, made ready or picked up.
export function jobTimeWords(j: JobOrder): string {
  const day = j.stage === 'Ordered' ? j.orderedAt : j.movedAt;
  if (j.stage === 'Picked up')
    return j.pickedUpOn ? `Picked up ${formatShortDate(j.pickedUpOn)} · Paid` : 'Picked up · Paid';
  if (!day) return '';
  const ago = daysAgo(day);
  if (j.stage === 'Ready')
    return `Ready ${ago === 0 ? 'today' : ago === 1 ? 'since yesterday' : `since ${formatShortDate(manilaDayKey(day))}`}`;
  const when = ago === 0 ? 'today' : ago === 1 ? 'yesterday' : `${ago} days ago`;
  return `${j.stage === 'Ordered' ? 'Ordered' : 'Started'} ${when}`;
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
