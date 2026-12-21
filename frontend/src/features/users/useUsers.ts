import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { listUsers, resetUserPassword, updateUser } from '@/api/users';
import { showError, showUndo } from '@/lib/undoToast';
import { useDebounced } from '@/lib/useDebounced';
import { useRefresh } from '@/lib/useRefresh';
import type { StaffAccount } from '@/types/auth';

// The clinic's accounts, kept under 'users': the list by role and search, disabling or enabling
// one (with Undo), and a new one-time password.

export function useUsers(role: StaffAccount['role'] | undefined, query: string) {
  const search = useDebounced(query.trim(), 300);
  const result = useQuery({
    queryKey: ['users', role ?? 'all', search],
    queryFn: () => listUsers({ role, search }),
    placeholderData: keepPreviousData,
  });
  return {
    users: result.data ?? [],
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

// A disabled account cannot sign in and is signed out everywhere; Undo enables it again.
export function useSetActive() {
  const refresh = useRefresh('user');
  const setActive = (user: StaffAccount, isActive: boolean) =>
    updateUser(user.id, { isActive }).finally(refresh);
  return useMutation({
    mutationFn: ({ user, isActive }: { user: StaffAccount; isActive: boolean }) =>
      setActive(user, isActive),
    onSuccess: (_, { user, isActive }) =>
      showUndo(
        `${user.fullName} ${isActive ? 'enabled' : 'disabled'}`,
        () => void setActive(user, !isActive).catch((e) => showError(errorMessage(e))),
      ),
    onError: (e) => showError(errorMessage(e)),
  });
}

// The account is signed out and back on a one-time password: its row and filter change too.
export function useResetUserPassword(id: string) {
  const refresh = useRefresh('user');
  return useMutation({ mutationFn: () => resetUserPassword(id), onSettled: refresh });
}
