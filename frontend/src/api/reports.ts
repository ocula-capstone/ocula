import { api } from '@/api/client';
import type { RevenueReport } from '@/types/clinic';

// The end-of-day revenue report of one branch for one Manila day ("YYYY-MM-DD"), worked out live by
// the server when asked. Sent as the screens use it, so there is no conversion. 403
// branch_forbidden for another branch, 422 for a future day.
export const getRevenueReport = (branchId: string, date: string) =>
  api<RevenueReport>(`/reports/revenue?${new URLSearchParams({ branchId, date })}`);

// A day saved on the server for one branch (POST /reports/eod; the nightly job saves each day too),
// as far as its approval goes: who checked it, and when. Staff do not print the sheet, so this is
// the day's check.
export interface SavedDay {
  id: string;
  date: string;
  branch: { id: string; code: string; name: string };
  checkedBy: { id: string; fullName: string } | null;
  checkedAt: string | null;
}

// The saved days of a branch from one Manila day to another, newest first (up to 90).
export const listSavedDays = (branchId: string, from: string, to: string) =>
  api<SavedDay[]>(`/reports/eod?${new URLSearchParams({ branchId, from, to })}`);

// Saves the day (admin, staff). Saving again replaces it and clears its check.
export const saveDay = (branchId: string, date: string) =>
  api<SavedDay>('/reports/eod', { method: 'POST', body: { branchId, date } });

// Checked: who and when (admin, staff, doctors).
export const checkDay = (id: string) =>
  api<SavedDay>(`/reports/eod/${id}/check`, { method: 'POST' });
