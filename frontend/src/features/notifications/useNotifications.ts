import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { countUnread, listNotifications, markAllRead, markRead } from '@/api/notifications';
import { showUndo } from '@/lib/undoToast';

// The server has no push: the bell and the open list ask again every minute while the tab is open
// (and when the person comes back to the tab).
const POLL_MS = 60_000;

export const useUnreadCount = () =>
  useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: countUnread,
    refetchInterval: POLL_MS,
  }).data ?? 0;

export function useNotifications() {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: listNotifications,
    refetchInterval: POLL_MS,
  });
  // After a change, or a failed one, both the list and the bell show the server's state again.
  const settle = {
    onError: (e: unknown) => showUndo(errorMessage(e)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  };
  const readOne = useMutation({ mutationFn: markRead, ...settle });
  const readAll = useMutation({ mutationFn: markAllRead, ...settle });
  return {
    notices: list.data ?? [],
    isLoading: list.isLoading,
    error: list.error,
    retry: () => void list.refetch(),
    markRead: (id: string) => readOne.mutate(id),
    markAllRead: () => readAll.mutate(),
    isMarkingAll: readAll.isPending,
  };
}
