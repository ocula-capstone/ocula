import { formatShortDate } from '@/lib/dates';
import type { Bill, JobOrder, PaymentMethod, ProductChoice } from '@/types/clinic';

// How Billing and the job-order board say things.

export const METHOD: Record<PaymentMethod, string> = { cash: 'Cash', gcash: 'GCash', card: 'Card' };

// An order line: "2 × Lens solution".
export const itemWords = (item: Bill['items'][number]) =>
  `${item.quantity > 1 ? `${item.quantity} × ` : ''}${item.name}`;

// A payment: "Dec 14 · GCash 1234567".
export const paymentWords = (p: Bill['payments'][number]) =>
  `${formatShortDate(p.day)} · ${METHOD[p.method]}${p.reference ? ` ${p.reference}` : ''}`;

// "3 in stock", "out of stock", or "service" for what has no stock (the eye exam).
export const stockWords = (p: ProductChoice) =>
  p.inStock === null ? 'service' : p.inStock === 0 ? 'out of stock' : `${p.inStock} in stock`;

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
  Ordered: { label: 'Send to lab', done: 'sent to the lab' },
  'In lab': { label: 'Mark ready', done: 'ready for pickup' },
  Ready: { label: 'Picked up', done: 'picked up' },
};
