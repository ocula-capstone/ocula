import { api } from '@/api/client';
import { JOB, type ApiJobStatus } from '@/api/jobOrders';
import { manilaDayKey } from '@/lib/dates';
import type {
  Bill,
  DiscountType,
  LensOption,
  PatientOrder,
  PaymentMethod,
  ProductCategory,
} from '@/types/clinic';

// The orders endpoints, and the one place a server order becomes the PatientOrder the screens draw.
// Job orders have their own file (api/jobOrders.ts).

export interface ApiOrder {
  id: string;
  code: string;
  status: 'draft' | 'confirmed' | 'completed' | 'cancelled';
  createdAt: string;
  total: number;
  amountPaid: number;
  balance: number;
  jobOrder: { status: ApiJobStatus } | null;
}

const STATUS: Record<ApiOrder['status'], PatientOrder['status']> = {
  draft: 'Draft',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const toOrder = (o: ApiOrder): PatientOrder => ({
  id: o.id,
  code: o.code,
  status: STATUS[o.status],
  day: manilaDayKey(o.createdAt),
  total: o.total,
  paid: o.amountPaid,
  balance: o.balance,
  job: o.jobOrder && JOB[o.jobOrder.status],
});

// An order with everything Billing shows (GET /orders sends the whole order). `amountPaid` is
// paid less refunded. The patient's own list (GET /me/orders) leaves out the notes and who took
// each payment or refund.
interface ApiBill extends ApiOrder {
  patient: { id: string; fullName: string };
  branch: { id: string };
  notes?: string | null;
  items: {
    // null on a line typed in Others, which has its description instead.
    product: { name: string; category: ProductCategory } | null;
    description?: string | null;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    lensOptions?: LensOption[];
  }[];
  subtotal: number;
  discount: number;
  discountType?: DiscountType | null;
  discountReference?: string | null;
  refunded?: number;
  cancelledAt?: string | null;
  payments: {
    id: string;
    amount: number;
    method: PaymentMethod;
    reference: string | null;
    paidAt: string;
    receivedBy?: { fullName: string } | null;
  }[];
  refunds?: {
    id: string;
    amount: number;
    method: PaymentMethod;
    reference: string | null;
    reason: string;
    refundedAt: string;
    refundedBy?: { fullName: string } | null;
  }[];
}

const toBill = (o: ApiBill): Bill => ({
  ...toOrder(o),
  patient: o.patient.fullName,
  patientId: o.patient.id,
  branchId: o.branch.id,
  items: o.items.map(({ product, description, lensOptions, ...line }) => ({
    name: product?.name ?? description ?? '',
    category: product?.category ?? 'service',
    lensOptions: lensOptions ?? [],
    ...line,
  })),
  subtotal: o.subtotal,
  discount: o.discount,
  discountType: o.discountType ?? null,
  discountReference: o.discountReference ?? null,
  notes: o.notes ?? null,
  payments: o.payments.map((p) => ({
    id: p.id,
    amount: p.amount,
    method: p.method,
    reference: p.reference,
    day: manilaDayKey(p.paidAt),
    by: p.receivedBy?.fullName ?? null,
  })),
  refunds: (o.refunds ?? []).map((r) => ({
    id: r.id,
    amount: r.amount,
    method: r.method,
    reference: r.reference,
    reason: r.reason,
    day: manilaDayKey(r.refundedAt),
    by: r.refundedBy?.fullName ?? null,
  })),
  refunded: o.refunded ?? 0,
  cancelledOn: o.cancelledAt ? manilaDayKey(o.cancelledAt) : null,
});

// Billing's lists at a branch, newest first: money still owed, fully paid (confirmed or completed
// with nothing owed), the orders made on one Manila day, one order by its number (OR-000123 or
// 123), or one patient's orders. shortcut: the newest 100; page through them if a branch ever has
// more than that in one list.
export const listBills = (
  branchId: string | undefined,
  filter:
    | { withBalance: true }
    | { paid: true }
    | { day: string }
    | { search: string }
    | { patientId: string },
) => {
  const params = new URLSearchParams({
    pageSize: '100',
    ...(branchId && { branchId }),
    ...('withBalance' in filter
      ? { withBalance: 'true' }
      : 'paid' in filter
        ? { paid: 'true' }
        : 'day' in filter
          ? { from: filter.day, to: filter.day }
          : filter),
  });
  return api<{ items: ApiBill[] }>(`/orders?${params}`).then((res) => res.items.map(toBill));
};

// One order, by id.
export const getOrder = (id: string) => api<ApiBill>(`/orders/${id}`).then(toBill);

// What a new order holds; the server prices each item and takes the discount off the whole order.
// Lens options go on the lens item only (422 on any other).
export interface NewOrder {
  patientId: string;
  branchId: string;
  prescriptionId: string | null;
  // A product, or a line typed in Others: what was done and its amount (priced as typed, no stock).
  items: (
    | { productId: string; quantity: number; lensOptions?: LensOption[] }
    | { description: string; unitPrice: number; quantity: number }
  )[];
  discount: number;
  discountType: DiscountType | null;
  discountReference: string | null;
  notes: string | null;
}

// A draft order (no stock taken yet). 409 product_inactive.
export const createOrder = (order: NewOrder) =>
  api<ApiBill>('/orders', { method: 'POST', body: order }).then(toBill);

// Changes a draft: the items sent replace the whole list. The patient and branch stay.
export const updateOrder = (id: string, o: NewOrder) =>
  api<ApiBill>(`/orders/${id}`, {
    method: 'PATCH',
    body: {
      prescriptionId: o.prescriptionId,
      items: o.items,
      discount: o.discount,
      discountType: o.discountType,
      discountReference: o.discountReference,
      notes: o.notes,
    },
  }).then(toBill);

// Confirms a draft: the stock is taken, and with a job order (glasses to make) the glasses go on
// the job-order board, which only tracks where they are (the lab is another company). 409
// insufficient_stock (the draft stays, to change and confirm again).
// `lab` names where the job order's work goes (the repair shop); null is the lab.
export const confirmOrder = (id: string, createJobOrder: boolean, lab: string | null = null) =>
  api<ApiBill>(`/orders/${id}/confirm`, {
    method: 'POST',
    body: { createJobOrder, ...(createJobOrder && lab && { lab }) },
  }).then(toBill);

// The signed-in patient's orders (not drafts), newest first, with their payments and glasses stage.
export const listMyOrders = () => api<ApiBill[]>('/me/orders').then((rows) => rows.map(toBill));

// A payment on a confirmed order; GCash and card need the reference, salary deduction the company
// or employee number. 409 overpayment when it is more than the balance, order_not_confirmed for a
// draft.
export type Payment = { amount: number; method: PaymentMethod; reference: string };
export const recordPayment = (id: string, payment: Payment) =>
  api<ApiBill>(`/orders/${id}/payments`, {
    method: 'POST',
    body: { ...payment, reference: payment.reference || null },
  }).then(toBill);

// Money given back on a confirmed order (with the reason). 409 refund_too_large when it is more
// than was kept.
export const refundOrder = (id: string, refund: Payment & { reason: string }) =>
  api<ApiBill>(`/orders/${id}/refunds`, {
    method: 'POST',
    body: { ...refund, reference: refund.reference || null },
  }).then(toBill);

// Cancels an order with the reason; its stock goes back. Money kept is refunded in the same step
// the way `refund` says (without it: 409 has_payments). 409 job_released once the glasses are out.
export const cancelOrder = (
  id: string,
  reason: string,
  refund?: { method: PaymentMethod; reference: string },
) =>
  api<ApiBill>(`/orders/${id}/cancel`, {
    method: 'POST',
    body: {
      reason,
      ...(refund && { refundMethod: refund.method, refundReference: refund.reference || null }),
    },
  }).then(toBill);
