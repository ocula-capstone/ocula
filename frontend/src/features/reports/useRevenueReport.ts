import { useQuery } from '@tanstack/react-query';
import { getRevenueReport } from '@/api/reports';

// One branch's revenue report for one day. Asked again whenever it is opened, so it always shows the
// day as it is now; `enabled` waits for a branch (and, for the dashboard button, for a press).
export function useRevenueReport(branchId: string | undefined, date: string, enabled = true) {
  const result = useQuery({
    queryKey: ['reports', 'revenue', branchId, date],
    queryFn: () => getRevenueReport(branchId!, date),
    enabled: enabled && Boolean(branchId),
  });
  return {
    report: result.data,
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}
