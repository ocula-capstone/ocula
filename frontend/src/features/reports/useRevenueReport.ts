import { useQuery } from '@tanstack/react-query';
import { getRevenueReport } from '@/api/reports';
import { loadOf } from '@/lib/useRefresh';

// One branch's revenue report for one day. Asked again whenever it is opened (never kept as fresh),
// so a payment taken a moment ago is in it; nothing is asked without a branch.
export function useRevenueReport(branchId: string | undefined, date: string) {
  const result = useQuery({
    queryKey: ['reports', 'revenue', branchId, date],
    queryFn: () => getRevenueReport(branchId!, date),
    enabled: Boolean(branchId),
    staleTime: 0,
  });
  return { report: result.data, ...loadOf(result) };
}
