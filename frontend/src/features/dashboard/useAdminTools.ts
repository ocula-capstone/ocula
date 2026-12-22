import { useMutation } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { markNoShows } from '@/api/appointments';
import { runRecalls } from '@/api/recalls';
import { plural } from '@/lib/format';
import { showError, showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';

// The admin's two tools: the nightly jobs run now (for a missed night, or to see a change at once).
// Each says what it did and refreshes the lists it changes.

export function useRunRecalls() {
  const refresh = useRefresh('recall');
  return useMutation({
    mutationFn: runRecalls,
    onSuccess: (r) =>
      showUndo(
        `Recalls updated: ${plural(r.created, 'new checkup')}, ${plural(r.notified, 'patient')} notified`,
      ),
    onError: (e) => showError(errorMessage(e)),
    onSettled: refresh,
  });
}

export function useMarkNoShows() {
  const refresh = useRefresh('noShows');
  return useMutation({
    mutationFn: markNoShows,
    onSuccess: (r) => showUndo(`${plural(r.marked, 'visit')} marked as no-show`),
    onError: (e) => showError(errorMessage(e)),
    onSettled: refresh,
  });
}
