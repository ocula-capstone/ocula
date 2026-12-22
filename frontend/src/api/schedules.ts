import { api } from '@/api/client';

// A doctor as the schedule endpoints name them.
export type Doctor = { id: string; fullName: string };

// The doctors' weekly hours (GET /schedules), as the server sends them: who works at which branch
// on which day (0 Sunday … 6 Saturday), from when to when ("09:00", Manila).
export interface DoctorHours {
  id: string;
  optometrist: Doctor;
  branch: { id: string; code: string; name: string };
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isActive: boolean;
  slotMinutes: number;
}

// The active hours, at one branch on one weekday when given (every doctor's otherwise).
export const listSchedules = (filter: { branchId?: string; dayOfWeek?: number } = {}) =>
  api<DoctorHours[]>(
    `/schedules?${new URLSearchParams({
      isActive: 'true',
      ...(filter.branchId && { branchId: filter.branchId }),
      ...(filter.dayOfWeek !== undefined && { dayOfWeek: String(filter.dayOfWeek) }),
    })}`,
  );

// A doctor's hours as the admin types them (times "09:00", 24-hour; visits 15–60 minutes).
export interface HoursInput {
  optometristId: string;
  branchId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
}

// Add or change hours (admin, staff). 409 schedule_overlap with the same doctor's hours at that
// branch that day; 422 under the field for a bad time or length.
export const createSchedule = (input: HoursInput) =>
  api<DoctorHours>('/schedules', { method: 'POST', body: input });

export const updateSchedule = (id: string, input: HoursInput) =>
  api<DoctorHours>(`/schedules/${id}`, { method: 'PATCH', body: input });

export const deleteSchedule = (id: string) => api<void>(`/schedules/${id}`, { method: 'DELETE' });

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

// The clinic's doctors as the public site lists them (GET /catalog/optometrists, no sign-in):
// names and branches only.
interface PublicDoctor {
  id: string;
  fullName: string;
  branches: { id: string; code: string; name: string }[];
}

export const listDoctors = () => api<PublicDoctor[]>('/catalog/optometrists');
