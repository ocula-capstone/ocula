import { api } from '@/api/client';
import { manilaDayKey } from '@/lib/dates';
import type { Recall, RecallState } from '@/types/clinic';

// The recalls endpoints (yearly checkup reminders, the backend's CRM), and the one place a server
// recall becomes the Recall the screens draw.

export interface ApiRecall {
  id: string;
  patient: { id: string; fullName: string; phone: string | null; hasAccount: boolean };
  dueDate: string;
  daysOverdue: number;
  reason: string;
  status: RecallState;
  lastContactedAt: string | null;
  contactedBy: { id: string; fullName: string } | null;
}

export const toRecall = (r: ApiRecall): Recall => ({
  id: r.id,
  patientId: r.patient.id,
  patient: r.patient.fullName,
  phone: r.patient.phone,
  hasAccount: r.patient.hasAccount,
  reason: r.reason,
  dueDate: r.dueDate,
  daysOverdue: r.daysOverdue,
  state: r.status,
  lastContactedOn: r.lastContactedAt && manilaDayKey(r.lastContactedAt),
  contactedBy: r.contactedBy?.fullName,
});

const query = (params: Record<string, string | undefined>) =>
  new URLSearchParams(
    Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])),
  ).toString();

// The call list: open recalls (pending or notified) that are overdue or due within the recall
// window, soonest first, at `branchId` (every branch the person works at without one). shortcut:
// one page of 100 is a branch's call list; page through it if a branch ever has more due.
export const listRecalls = (branchId: string | undefined, search: string) =>
  api<{ items: ApiRecall[] }>(
    `/recalls?${query({ branchId, search: search || undefined, pageSize: '100' })}`,
  ).then((res) => res.items.map(toRecall));

// How many open recalls are overdue, for the menu badge and the dashboard (one row asked, the total
// read).
export const countOverdue = (branchId: string | undefined) =>
  api<{ total: number }>(`/recalls?${query({ branchId, due: 'overdue', pageSize: '1' })}`).then(
    (res) => res.total,
  );

// Staff phoned or messaged the patient: the recall becomes notified, with today as last contacted.
export const markContacted = (id: string) =>
  api<ApiRecall>(`/recalls/${id}/contacted`, { method: 'POST' }).then(toRecall);

// The patient booked their checkup: the recall closes as booked. 409 invalid_status once closed.
export const markBooked = (id: string) =>
  api<ApiRecall>(`/recalls/${id}/booked`, { method: 'POST' }).then(toRecall);

// Closes the recall without a visit (moved away, has another clinic…). 409 invalid_status once
// closed.
export const dismissRecall = (id: string, reason: string) =>
  api<ApiRecall>(`/recalls/${id}/dismiss`, {
    method: 'POST',
    body: reason ? { reason } : {},
  }).then(toRecall);

// Admin: run the nightly recall job now (it also runs every night): checkups created from the latest
// exams, and due patients with a login notified.
export const runRecalls = () =>
  api<{ created: number; replaced: number; booked: number; notified: number }>('/recalls/run', {
    method: 'POST',
  });
