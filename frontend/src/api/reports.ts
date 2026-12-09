import { api } from '@/api/client';
import type { RevenueReport } from '@/types/clinic';

// The end-of-day revenue report of one branch for one Manila day ("YYYY-MM-DD"), as it is now.
// shortcut: GET /reports/revenue is proposed to Renz and answered only by the fake server so far;
// on staging it fails until he adds it. Sent as the screens use it, so there is no conversion.
export const getRevenueReport = (branchId: string, date: string) =>
  api<RevenueReport>(`/reports/revenue?${new URLSearchParams({ branchId, date })}`);
