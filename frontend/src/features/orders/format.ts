import { formatShortDate } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import type { Bill, JobOrder, PaymentMethod, ProductChoice } from '@/types/clinic';

// How Billing and the job-order board say things.

export const METHOD: Record<PaymentMethod, string> = { cash: 'Cash', gcash: 'GCash', card: 'Card' };

// What is still owed at pickup: "₱500.00 to pay", or "Paid".
export const owedWords = (balance = 0) => (balance ? `${formatPeso(balance)} to pay` : 'Paid');

// An order line: "2 × Lens solution".
export const itemWords = (item: Bill['items'][number]) =>
  `${item.quantity > 1 ? `${item.quantity} × ` : ''}${item.name}`;

// A payment: "Dec 14 · GCash 1234567".
export const paymentWords = (p: Bill['payments'][number]) =>
  `${formatShortDate(p.day)} · ${METHOD[p.method]}${p.reference ? ` ${p.reference}` : ''}`;

// Shades are frames on the server (no category of their own), told apart by name. shortcut: a
// product must be named "… shades" or "… sunglasses"; use a real category once the server has one.
export const isShades = (p: { name: string }) => /shades|sunglass/i.test(p.name);

// Does a saved order look like glasses to make (a job order for the lab)? Only lenses tell: shades
// and eyeglass frames are both 'frame' on the server, and plain shades are handed over at once. A
// frame alone (the patient's lenses fitted to it) is ticked by hand.
export const needsLab = (bill: Bill) => bill.items.some((i) => i.category === 'lens');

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
