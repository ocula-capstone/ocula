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
