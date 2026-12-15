import { useMutation, useQuery } from '@tanstack/react-query';
import { checkDay, listSavedDays, saveDay, type SavedDay } from '@/api/reports';
import { useRefresh } from '@/lib/useRefresh';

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
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

// The saved record of one branch and day, or null when the day is not saved yet.
export function useDayCheck(branchId: string | undefined, date: string) {
  const { days, ...rest } = useSavedDays(branchId, date, date);
  return { saved: days[0] ?? null, ...rest };
}

export function useCheckDay() {
  const refresh = useRefresh('reports');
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
