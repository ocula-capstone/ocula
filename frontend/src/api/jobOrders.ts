import { api } from '@/api/client';
import { manilaDayKey } from '@/lib/dates';
import type { JobOrder, JobStage, PatientOrder } from '@/types/clinic';

// The job-order endpoints (GET /job-orders and its steps), and the one place a server job order
// becomes the JobOrder the board draws, and a job status the stage word the screens say.

export type ApiJobStatus = 'pending' | 'at_lab' | 'ready' | 'released' | 'cancelled';

// The server's job statuses as the screens say them, in the order the glasses move.
export const JOB: Record<ApiJobStatus, NonNullable<PatientOrder['job']>> = {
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
