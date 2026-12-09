import { api } from '@/api/client';
import { formatShortDate, manilaDayKey } from '@/lib/dates';
import type { JobOrder, JobStage, PatientOrder } from '@/types/clinic';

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

// The job-order board's columns, left to right: every stage but Cancelled.
export const JOB_STAGES = Object.values(JOB).filter((s): s is JobStage => s !== 'Cancelled');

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

// A job order as GET /job-orders sends it (the fields the screens use).
interface ApiJobOrder {
  id: string;
  code: string;
  status: ApiJobStatus;
  promisedDate: string | null;
  lastContactedAt: string | null;
  contactedBy: { id: string; fullName: string } | null;
  order: { code: string; balance: number };
  patient: { id: string; fullName: string; hasAccount: boolean };
}

const toJobOrder = (j: ApiJobOrder): JobOrder => ({
  id: j.id,
  patient: j.patient.fullName,
  patientId: j.patient.id,
  // The job order lists no products: its order's number stands in for what is being made.
  item: `${j.code} · ${j.order.code}`,
  stage: JOB[j.status],
  due: j.promisedDate ? formatShortDate(j.promisedDate) : 'no date',
  balance: j.order.balance,
  hasAccount: j.patient.hasAccount,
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

// Staff phoned the patient (e.g. glasses ready): saved for every computer. 409 invalid_status once
// the glasses are picked up or the job is cancelled.
export const markJobOrderContacted = (id: string) =>
  api<ApiJobOrder>(`/job-orders/${id}/contacted`, { method: 'POST' }).then(toJobOrder);
