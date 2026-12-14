import { api } from '@/api/client';
import { manilaDayKey } from '@/lib/dates';
import type { Bill, JobOrder, JobStage, PatientOrder, PaymentMethod } from '@/types/clinic';

// The orders endpoints, and the one place a server order becomes the PatientOrder the screens draw
// (and a job status the stage word they say).

export type ApiJobStatus = 'pending' | 'at_lab' | 'ready' | 'released' | 'cancelled';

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

// An order with everything Billing shows (GET /orders sends the whole order).
// The patient's own list (GET /me/orders) leaves out the notes and who took each payment.
interface ApiBill extends ApiOrder {
  patient: { id: string; fullName: string };
  branch: { id: string };
  notes?: string | null;
  items: {
    product: { name: string; category: string };
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }[];
  subtotal: number;
  discount: number;
  payments: {
    id: string;
    amount: number;
    method: PaymentMethod;
    reference: string | null;
    paidAt: string;
    receivedBy?: { fullName: string } | null;
  }[];
}

const toBill = (o: ApiBill): Bill => ({
  ...toOrder(o),
  patient: o.patient.fullName,
  patientId: o.patient.id,
  branchId: o.branch.id,
  items: o.items.map(({ product, ...line }) => ({
    name: product.name,
    category: product.category,
    ...line,
  })),
  subtotal: o.subtotal,
  discount: o.discount,
  notes: o.notes ?? null,
  payments: o.payments.map((p) => ({
    id: p.id,
    amount: p.amount,
    method: p.method,
    reference: p.reference,
    day: manilaDayKey(p.paidAt),
    by: p.receivedBy?.fullName ?? null,
  })),
});

// Billing's lists at a branch: money still owed, or the orders made on one Manila day, or one order
// by its number (OR-000123 or 123), or one patient's orders, or the orders at one status.
// shortcut: the newest 100; page through them if a branch ever has more than that in one list.
export const listBills = (
  branchId: string | undefined,
  filter:
    | { withBalance: true }
    | { day: string }
    | { search: string }
    | { patientId: string }
    | { status: 'confirmed' | 'completed' },
) => {
  const params = new URLSearchParams({
    pageSize: '100',
    ...(branchId && { branchId }),
    ...('withBalance' in filter
      ? { withBalance: 'true' }
      : 'day' in filter
        ? { from: filter.day, to: filter.day }
        : filter),
  });
  return api<{ items: ApiBill[] }>(`/orders?${params}`).then((res) => res.items.map(toBill));
};

// Fully paid: completed orders, and confirmed ones with nothing owed (glasses not picked up yet),
// newest first. The server has no "paid" filter (question 29), so both lists are fetched and the
// owing ones dropped here. shortcut: of the newest 100 confirmed orders, most still owe, so an
// older paid one not yet picked up can be missing; ask for the filter, or page, if that bites.
export const listPaidBills = (branchId: string | undefined) =>
  Promise.all([
    listBills(branchId, { status: 'confirmed' }),
    listBills(branchId, { status: 'completed' }),
  ]).then((lists) =>
    lists
      .flat()
      .filter((b) => b.balance === 0)
      .sort((a, b) => b.day.localeCompare(a.day)),
  );

// One order, by id.
export const getOrder = (id: string) => api<ApiBill>(`/orders/${id}`).then(toBill);

// What a new order holds; the server prices each item and takes the discount off the whole order.
export interface NewOrder {
  patientId: string;
  branchId: string;
  prescriptionId: string | null;
  items: { productId: string; quantity: number }[];
  discount: number;
  notes: string | null;
}

// A draft order (no stock taken yet). 409 product_inactive.
export const createOrder = (order: NewOrder) =>
  api<ApiBill>('/orders', { method: 'POST', body: order }).then(toBill);

// Changes a draft: the items sent replace the whole list. The patient and branch stay.
export const updateOrder = (id: string, { prescriptionId, items, discount, notes }: NewOrder) =>
  api<ApiBill>(`/orders/${id}`, {
    method: 'PATCH',
    body: { prescriptionId, items, discount, notes },
  }).then(toBill);

// Confirms a draft: the stock is taken, and with a job order (glasses to make) the glasses go on
// the job-order board, which only tracks where they are (the lab is another company). 409
// insufficient_stock (the draft stays, to change and confirm again).
export const confirmOrder = (id: string, createJobOrder: boolean) =>
  api<ApiBill>(`/orders/${id}/confirm`, { method: 'POST', body: { createJobOrder } }).then(toBill);

// The signed-in patient's orders (not drafts), newest first, with their payments and glasses stage.
export const listMyOrders = () => api<ApiBill[]>('/me/orders').then((rows) => rows.map(toBill));

// A payment on a confirmed order; GCash and card need the reference. 409 overpayment when it is
// more than the balance, order_not_confirmed for a draft.
export type Payment = { amount: number; method: PaymentMethod; reference: string };
export const recordPayment = (id: string, payment: Payment) =>
  api<ApiBill>(`/orders/${id}/payments`, {
    method: 'POST',
    body: { ...payment, reference: payment.reference || null },
  }).then(toBill);

// Cancels an order with the reason; its stock goes back. 409 has_payments once money was taken.
export const cancelOrder = (id: string, reason: string) =>
  api<ApiBill>(`/orders/${id}/cancel`, { method: 'POST', body: { reason } }).then(toBill);

// A job order as GET /job-orders sends it (the fields the screens use).
interface ApiJobOrder {
  id: string;
  code: string;
  status: ApiJobStatus;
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
  // The job order lists no products: its order's number stands in for what is being made.
  item: `${j.code} · ${j.order.code}`,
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
export const listJobOrders = (status: ApiJobStatus, branchId?: string) => {
  const params = new URLSearchParams({ status, pageSize: '100' });
  if (branchId) params.set('branchId', branchId);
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
