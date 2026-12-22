import { api } from '@/api/client';
import { manilaDayKey } from '@/lib/dates';
import type {
  Bill,
  DiscountType,
  LensOption,
  PatientOrder,
  PaymentMethod,
  ProductCategory,
  JobOrder,
  JobStage,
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

// The job-order endpoints (GET /job-orders and its steps), and the one place a server job order
// becomes the JobOrder the board draws, and a job status the stage word the screens say.

type ApiJobStatus = 'pending' | 'at_lab' | 'ready' | 'released' | 'cancelled';

// The server's job statuses as the screens say them, in the order the glasses move.
const JOB: Record<ApiJobStatus, NonNullable<PatientOrder['job']>> = {
  pending: 'Ordered',
  at_lab: 'In lab',
  ready: 'Ready',
  released: 'Picked up',
  cancelled: 'Cancelled',
};

// The job-order board's columns, left to right: every status but cancelled, and its stage.
export const BOARD_STATUSES = (Object.keys(JOB) as ApiJobStatus[]).filter((s) => s !== 'cancelled');
export const JOB_STAGES = BOARD_STATUSES.map((s) => JOB[s] as JobStage);

// The job order `lab` of a frame repair (null is the lab).
export const REPAIR_SHOP = 'Repair shop';

// A job order as GET /job-orders sends it (the fields the screens use).
interface ApiJobOrder {
  id: string;
  code: string;
  status: ApiJobStatus;
  // Where the work went: 'Repair shop' for a repair; null for the lab.
  lab: string | null;
  createdAt: string;
  // shortcut: the last change of any kind (a call too), standing in for when it moved; ask for a
  // statusChangedAt if the times read wrong.
  updatedAt: string;
  releasedAt: string | null;
  lastContactedAt: string | null;
  contactedBy: { id: string; fullName: string } | null;
  order: { id: string; code: string; balance: number };
  patient: { id: string; fullName: string; phone: string | null; hasAccount: boolean };
}

const toJobOrder = (j: ApiJobOrder): JobOrder => ({
  id: j.id,
  patient: j.patient.fullName,
  patientId: j.patient.id,
  // The job order lists no products: its number stands in for what is being made.
  item: j.code,
  orderedAt: j.createdAt,
  movedAt: j.updatedAt,
  ...(j.lab === REPAIR_SHOP && { repair: true }),
  stage: JOB[j.status],
  orderId: j.order.id,
  phone: j.patient.phone,
  balance: j.order.balance,
  hasAccount: j.patient.hasAccount,
  ...(j.releasedAt && { pickedUpOn: manilaDayKey(j.releasedAt) }),
  ...(j.lastContactedAt && { lastContactedOn: manilaDayKey(j.lastContactedAt) }),
  ...(j.contactedBy && { contactedBy: j.contactedBy.fullName }),
});

// shortcut: the first 100 job orders; page through them if a branch ever has more at one stage.
// `releasedFrom` (a Manila day) keeps the ones picked up since then, last picked up first.
export const listJobOrders = (status: ApiJobStatus, branchId?: string, releasedFrom?: string) => {
  const params = new URLSearchParams({ status, pageSize: '100' });
  if (branchId) params.set('branchId', branchId);
  if (releasedFrom) {
    params.set('releasedFrom', releasedFrom);
    params.set('sort', 'releasedAt');
  }
  return api<{ items: ApiJobOrder[] }>(`/job-orders?${params}`).then((res) =>
    res.items.map(toJobOrder),
  );
};

// Where a card's one step takes the glasses; Picked up is the release.
const NEXT_STATUS: Partial<
  Record<JobOrder['stage'], Exclude<ApiJobStatus, 'pending' | 'cancelled'>>
> = { Ordered: 'at_lab', 'In lab': 'ready', Ready: 'released' };

// The glasses move one step: to the lab, ready (the server tells the patient), or picked up (409
// balance_due while money is owed). 409 invalid_status when the job is already further along.
export const advanceJobOrder = (j: JobOrder) => {
  const to = NEXT_STATUS[j.stage];
  if (!to) throw new Error(`A job order that is ${j.stage} has no next step.`);
  return api<ApiJobOrder>(
    to === 'released' ? `/job-orders/${j.id}/release` : `/job-orders/${j.id}/status`,
    { method: 'POST', body: to === 'released' ? undefined : { status: to } },
  ).then(toJobOrder);
};

// Staff phoned the patient (e.g. glasses ready): saved for every computer. 409 invalid_status once
// the glasses are picked up or the job is cancelled.
export const markJobOrderContacted = (id: string) =>
  api<ApiJobOrder>(`/job-orders/${id}/contacted`, { method: 'POST' }).then(toJobOrder);
