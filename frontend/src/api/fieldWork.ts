import { api } from '@/api/client';
import { formatManilaTime } from '@/lib/dates';

// Company field work (admin and staff): a company's queue for a day, and checking a patient in on
// site (a checked-in field visit starting now). A patient with no company is linked to the site
// company on check-in. 409 already_checked_in, other_company.

export type QueueStatus = 'Registered' | 'Waiting' | 'In exam' | 'Done';

export interface QueueItem {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  status: QueueStatus;
  // "9:05 AM" once checked in.
  checkedInAt: string | null;
}

type ApiStatus = 'registered' | 'waiting' | 'in_exam' | 'done';
const STATUS: Record<ApiStatus, QueueStatus> = {
  registered: 'Registered',
  waiting: 'Waiting',
  in_exam: 'In exam',
  done: 'Done',
};

interface ApiQueue {
  counts: Record<ApiStatus, number>;
  items: {
    patient: { id: string; code: string; fullName: string; phone: string | null };
    queueStatus: ApiStatus;
    appointment: { startsAt: string } | null;
  }[];
}

// Today's queue at a company, in the server's order (in exam, waiting, registered, done).
export const getFieldQueue = (companyId: string) =>
  api<ApiQueue>(`/field-work/queue?${new URLSearchParams({ companyId })}`).then((q) => ({
    counts: q.counts,
    items: q.items.map((i): QueueItem => ({
      id: i.patient.id,
      code: i.patient.code,
      name: i.patient.fullName,
      phone: i.patient.phone,
      status: STATUS[i.queueStatus],
      checkedInAt: i.appointment && formatManilaTime(i.appointment.startsAt),
    })),
  }));

export const fieldCheckIn = (input: { companyId: string; patientId: string; branchId: string }) =>
  api<unknown>('/field-work/check-in', { method: 'POST', body: input });
