import { api } from '@/api/client';

// One-day doctor changes (GET/POST/DELETE /schedule-changes): on `date` at `branch`, `optometrist`
// is in instead of `replaces`, whose booked visits moved to them (same times; the patients are
// told). Errors: 409 covering_doctor_busy (the doctor in has visits at those times; nothing moves),
// schedule_change_exists; 422 for a past date or the same doctor.
export interface DoctorChange {
  id: string;
  date: string;
  branch: { id: string; code: string; name: string };
  optometrist: { id: string; fullName: string };
  replaces: { id: string; fullName: string };
  reason: string | null;
  movedAppointments: number;
}

// The changes on one day, at one branch or every branch.
export const listScheduleChanges = (date: string, branchId?: string) =>
  api<DoctorChange[]>(
    `/schedule-changes?${new URLSearchParams({ date, ...(branchId && { branchId }) })}`,
  );

export const createScheduleChange = (change: {
  date: string;
  branchId: string;
  optometristId: string;
  replacesId: string;
  reason?: string;
}) => api<DoctorChange>('/schedule-changes', { method: 'POST', body: change });

// Undo: the hours and the moved visits go back. 409 invalid_status for a past day,
// replaced_doctor_busy when the scheduled doctor now has visits at those times.
export const deleteScheduleChange = (id: string) =>
  api<void>(`/schedule-changes/${id}`, { method: 'DELETE' });
