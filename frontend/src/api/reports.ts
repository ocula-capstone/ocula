import { api } from '@/api/client';
import type { EodReport } from '@/types/clinic';

// The end-of-day report endpoints, and the one place the server's report becomes the EodReport the
// report sheet prints (revenue, job orders, stock; its patients come from the day's appointments).

interface ApiEod {
  jobOrders: {
    pending: number;
    atLab: number;
    ready: number;
    releasedToday: number;
    overdue: number;
  };
  stock: { low: { sku: string; name: string; out: boolean }[] };
  money: EodReport['money'];
}

const toReport = (d: ApiEod): EodReport => ({
  money: d.money,
  jobs: {
    Ordered: d.jobOrders.pending,
    'In lab': d.jobOrders.atLab,
    Ready: d.jobOrders.ready,
    'Picked up': d.jobOrders.releasedToday,
  },
  overdueJobs: d.jobOrders.overdue,
  restock: d.stock.low.map((s) => ({
    sku: s.sku,
    item: s.name,
    level: s.out ? 'Out of stock' : 'Low',
  })),
});

// The day as it is now ("YYYY-MM-DD", Manila; today when left out).
// 422 under `date` for a future day.
export const previewEod = (branchId: string, date?: string) => {
  const params = new URLSearchParams({ branchId });
  if (date) params.set('date', date);
  return api<ApiEod>(`/reports/eod/preview?${params}`).then(toReport);
};
