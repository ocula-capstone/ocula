import { orderMoney, type OrderDraft } from '@/features/orders/rules';
import { daysAgo, formatShortDate, manilaDayKey } from '@/lib/dates';
import { METHOD } from '@/lib/format';
import { formatPeso } from '@/lib/money';
import type {
  Bill,
  DiscountType,
  JobOrder,
  JobStage,
  LensOption,
  ProductChoice,
} from '@/types/clinic';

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
