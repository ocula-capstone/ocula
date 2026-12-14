import { formatShortDate } from '@/lib/dates';
import { METHOD } from '@/lib/format';
import type { Bill, DiscountType, JobOrder, LensOption, ProductChoice } from '@/types/clinic';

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

// "3 in stock", "out of stock", or "service" for what has no stock (the eye exam).
// What has no stock: lenses are made to order, the rest (the eye exam) is a service.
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
const JOB_NEXT: Partial<Record<JobOrder['stage'] | 'Repair', { label: string; done: string }>> = {
  Ordered: { label: 'Send to lab', done: 'sent to the lab' },
  // A frame repair's first step instead.
  Repair: { label: 'Send to repair shop', done: 'sent to the repair shop' },
  'In lab': { label: 'Mark ready', done: 'ready for pickup' },
  Ready: { label: 'Picked up', done: 'picked up' },
};

// A job order card's next step: a repair's first step goes to the repair shop.
export const nextStep = (j: Pick<JobOrder, 'stage' | 'repair'>) =>
  JOB_NEXT[j.repair && j.stage === 'Ordered' ? 'Repair' : j.stage];
