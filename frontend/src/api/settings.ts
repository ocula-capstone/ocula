import { api } from '@/api/client';

// The clinic-wide settings (GET /settings for anyone signed in; PATCH, admin only), as the server
// sends them.
export interface ClinicSettings {
  // A patient is due for a checkup this many months after their last final exam: 6, 12 or 24.
  recallIntervalMonths: number;
  // The call list shows checkups due within this many days (1–90).
  recallWindowDays: number;
  // The reorder level of an item that has none of its own (0–100).
  lowStockThreshold: number;
  // A new account (or a password reset) must change its one-time password on first sign-in.
  forcePasswordChange: boolean;
  // Minutes a doctor needs between visits at the two branches (0–180).
  travelMinutes: number;
}

export const getSettings = () => api<ClinicSettings>('/settings');

// 422 under the field for a value out of range.
export const updateSettings = (changes: ClinicSettings) =>
  api<ClinicSettings>('/settings', { method: 'PATCH', body: changes });
