import { api } from '@/api/client';

// The doctors' weekly hours (GET /schedules), as the server sends them: who works at which branch
// on which day (0 Sunday … 6 Saturday), from when to when ("09:00", Manila).
export interface DoctorHours {
  id: string;
  optometrist: { id: string; fullName: string };
  branch: { id: string; code: string; name: string };
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  isActive: boolean;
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
