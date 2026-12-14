import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import {
  listJobOrders,
  markJobOrderContacted,
  moveJobOrder,
  releaseJobOrder,
  updateJobOrder,
  type ApiJobStatus,
  type JobOrderFields,
} from '@/api/orders';
import { useBranch } from '@/features/branches/branchContext';
import { JOB_NEXT } from '@/features/orders/format';
import { addDays, manilaToday } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import type { JobOrder } from '@/types/clinic';

// Job orders at the branch being worked in (GET /job-orders), kept under 'job-orders', one list per
// status.

const BOARD: ApiJobStatus[] = ['pending', 'at_lab', 'ready', 'released'];

// Every column of the board; Picked up keeps the last 7 days (older ones are in the patient's
// record). shortcut: each column fetches its newest 100; page through them if a branch ever has
// more at one stage, or more pickups in 7 days than that.
export function useJobBoard() {
  const { current } = useBranch();
  const since = addDays(manilaToday(), -6);
  const results = useQueries({
    queries: BOARD.map((status) => ({
      queryKey: ['job-orders', current?.id ?? 'all', status],
      queryFn: () => listJobOrders(status, current?.id),
    })),
  });
  return {
    jobOrders: results
      .flatMap((r) => r.data ?? [])
      .filter((j) => j.stage !== 'Picked up' || (j.pickedUpOn ?? since) >= since),
    isLoading: results.some((r) => r.isPending),
    error: results.find((r) => r.error)?.error ?? null,
    retry: () => results.forEach((r) => void r.refetch()),
  };
}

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

// After a change: the board, the orders (picking up completes the order) and the patient's record.
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      ['job-orders', 'orders', 'patients'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
}

// A card's next step (JOB_NEXT): to the lab, ready, or picked up. A refusal (money still owed, or
// moved meanwhile) shows in the toast, and the board refreshes either way.
export function useAdvanceJob() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (j: JobOrder) =>
      j.stage === 'Ordered'
        ? moveJobOrder(j.id, 'at_lab')
        : j.stage === 'In lab'
          ? moveJobOrder(j.id, 'ready')
          : releaseJobOrder(j.id),
    onSuccess: (_, j) => showUndo(`${j.patient}: ${JOB_NEXT[j.stage]?.done}`),
    onError: (e) => showUndo(errorMessage(e)),
    onSettled: refresh,
  });
}

export function useSaveJob() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ job, fields }: { job: JobOrder; fields: JobOrderFields }) =>
      updateJobOrder(job.id, fields),
    onSuccess: (_, { job }) => showUndo(`${job.patient}'s job order saved`),
    onSettled: refresh,
  });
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
