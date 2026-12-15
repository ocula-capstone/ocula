import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import {
  BOARD_STATUSES,
  listJobOrders,
  markJobOrderContacted,
  advanceJobOrder,
} from '@/api/jobOrders';
import { useBranch } from '@/features/branches/branchContext';
import { JOB_NEXT } from '@/features/orders/format';
import { useOrdersRefresh } from '@/features/orders/useBilling';
import { addDays, manilaToday } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';
import type { JobOrder } from '@/types/clinic';

// Job orders at the branch being worked in (GET /job-orders), kept under 'job-orders', one list per
// status.

// Every column of the board; Picked up keeps the last 7 days, asked of the server (older ones are in
// the patient's record). shortcut: each column fetches its newest 100; page through them if a branch
// ever has more at one stage, or more pickups in 7 days than that.
export function useJobBoard() {
  const { current } = useBranch();
  const since = addDays(manilaToday(), -6);
  const results = useQueries({
    queries: BOARD_STATUSES.map((status) => {
      const from = status === 'released' ? since : undefined;
      return {
        queryKey: ['job-orders', current?.id ?? 'all', status, from ?? ''],
        queryFn: () => listJobOrders(status, current?.id, from),
      };
    }),
  });
  return {
    jobOrders: results.flatMap((r) => r.data ?? []),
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

// A card's next step (advanceJobOrder; JOB_NEXT says it): to the lab, ready, or picked up. A
// refusal (money still owed, or moved meanwhile) shows in the toast, and the board refreshes either
// way.
export function useAdvanceJob() {
  const refresh = useOrdersRefresh();
  return useMutation({
    mutationFn: advanceJobOrder,
    onSuccess: (_, j) => showUndo(`${j.patient}: ${JOB_NEXT[j.stage]?.done}`),
    onError: (e) => showUndo(errorMessage(e)),
    onSettled: refresh,
  });
}

// "Mark called" on a job order; a 409 (picked up or cancelled meanwhile) shows in the toast, and
// the list refreshes either way.
export function useMarkJobCalled() {
  const refresh = useRefresh('job-orders');
  const { mutate, isPending } = useMutation({
    mutationFn: (j: JobOrder) => markJobOrderContacted(j.id),
    onSuccess: (_, j) => showUndo(`${j.patient} marked as called`),
    onError: (e) => showUndo(errorMessage(e)),
    onSettled: refresh,
  });
  return { markCalled: mutate, isCalling: isPending };
}
