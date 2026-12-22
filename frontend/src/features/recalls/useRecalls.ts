import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { countOverdue, dismissRecall, listRecalls, markContacted } from '@/api/recalls';
import { branchQuery, useBranch } from '@/features/branches/branchContext';
import { loadOf } from '@/lib/load';
import { useDebounced } from '@/lib/useDebounced';
import { showUndo } from '@/lib/undoToast';
import type { Recall } from '@/types/clinic';

// The recalls call list at the branch being worked in (GET /recalls) and its actions. Every list is
// refetched after a change, and after a booking (useSaveVisit), since booking marks a recall
// booked.

export function useRecalls(search: string) {
  const { current } = useBranch();
  // The server searches once typing pauses, not on every key.
  const searched = useDebounced(search.trim(), 300);
  const result = useQuery({
    // The rows on screen stay while a search loads.
    ...branchQuery('recalls', current?.id, 'list', searched),
    queryFn: () => listRecalls(current?.id, searched),
  });
  return { recalls: result.data ?? [], ...loadOf(result) };
}

// How many open recalls are overdue here: the menu badge and the staff dashboard.
export function useOverdueCount(enabled = true) {
  const { current } = useBranch();
  const result = useQuery({
    ...branchQuery('recalls', current?.id, 'overdue'),
    queryFn: () => countOverdue(current?.id),
    enabled,
  });
  return { count: result.data, ...loadOf(result) };
}

type Action = { r: Recall } & ({ kind: 'contacted' } | { kind: 'dismiss'; reason: string });
const DONE: Record<Action['kind'], (r: Recall) => string> = {
  contacted: (r) => `${r.patient} marked as called`,
  dismiss: (r) => `${r.patient}'s recall dismissed`,
};

export function useRecallActions() {
  const queryClient = useQueryClient();
  const { mutate, isPending } = useMutation({
    mutationFn: (a: Action) =>
      a.kind === 'contacted' ? markContacted(a.r.id) : dismissRecall(a.r.id, a.reason),
    onSuccess: (_, a) => showUndo(DONE[a.kind](a.r)),
    onError: (e) => showUndo(errorMessage(e)),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['recalls'] }),
        // The patient's record and list show the recall too.
        queryClient.invalidateQueries({ queryKey: ['patients'] }),
      ]),
  });
  return {
    contacted: (r: Recall) => mutate({ r, kind: 'contacted' }),
    dismiss: (r: Recall, reason: string) => mutate({ r, kind: 'dismiss', reason }),
    isPending,
  };
}
