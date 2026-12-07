import { manilaDayKey } from '@/lib/dates';
import type { JobStage, PatientOrder } from '@/types/clinic';

// The orders endpoints, and the one place a server order becomes the PatientOrder the screens draw
// (and a job status the stage word they say).

type ApiJobStatus = 'pending' | 'at_lab' | 'ready' | 'released' | 'cancelled';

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
