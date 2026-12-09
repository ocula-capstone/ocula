import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { listJobOrders, markJobOrderContacted } from '@/api/orders';
import { useBranch } from '@/features/branches/branchContext';
import { showUndo } from '@/lib/undoToast';
import type { JobOrder } from '@/types/clinic';

// Job orders at the branch being worked in (GET /job-orders), kept under 'job-orders'.

// Glasses ready for pickup: the To call list's Glasses ready tab.
export function useReadyJobOrders() {
  const { current } = useBranch();
  const result = useQuery({
    queryKey: ['job-orders', current?.id ?? 'all', 'ready'],
    queryFn: () => listJobOrders('ready', current?.id),
  });
  return {
    jobOrders: result.data ?? [],
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

// "Mark called" on a job order; a 409 (picked up or cancelled meanwhile) shows in the toast, and the
// list refreshes either way.
export function useMarkJobCalled() {
  const queryClient = useQueryClient();
  const { mutate, isPending } = useMutation({
    mutationFn: (j: JobOrder) => markJobOrderContacted(j.id),
    onSuccess: (_, j) => showUndo(`${j.patient} marked as called`),
    onError: (e) => showUndo(errorMessage(e)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['job-orders'] }),
  });
  return { markCalled: mutate, isCalling: isPending };
}
