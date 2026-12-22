import { useQuery, useMutation } from '@tanstack/react-query';
import { getRevenueReport, checkDay, listSavedDays, saveDay, type SavedDay } from '@/api/reports';
import { loadOf, useRefresh } from '@/lib/useRefresh';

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

// The day's check ("Checked by …"), kept under 'reports': a branch's saved day, and checking it
// (saving it first when it is not saved yet). The archive lists the saved days.

export function useSavedDays(branchId: string | undefined, from: string, to: string) {
  const result = useQuery({
    queryKey: ['reports', 'eod', branchId, from, to],
    queryFn: () => listSavedDays(branchId!, from, to),
    enabled: Boolean(branchId),
  });
  return {
    days: result.data ?? [],
    ...loadOf(result),
  };
}

// The saved record of one branch and day, or null when the day is not saved yet.
export function useDayCheck(branchId: string | undefined, date: string) {
  const { days, ...rest } = useSavedDays(branchId, date, date);
  return { saved: days[0] ?? null, ...rest };
}

export function useCheckDay() {
  const refresh = useRefresh('report');
  return useMutation({
    mutationFn: async ({
      branchId,
      date,
      saved,
    }: {
      branchId: string;
      date: string;
      saved: SavedDay | null;
    }) => checkDay((saved ?? (await saveDay(branchId, date))).id),
    onSettled: refresh,
  });
}
