import { api } from '@/api/client';
import type { RevenueReport } from '@/types/clinic';

// The end-of-day revenue report of one branch for one Manila day ("YYYY-MM-DD"), worked out live by
// the server when asked. Sent as the screens use it, so there is no conversion. 403
// branch_forbidden for another branch, 422 for a future day.
export const getRevenueReport = (branchId: string, date: string) =>
  api<RevenueReport>(`/reports/revenue?${new URLSearchParams({ branchId, date })}`);
