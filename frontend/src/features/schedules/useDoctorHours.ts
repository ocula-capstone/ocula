import { useMutation, useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { deleteSchedule, listSchedules } from '@/api/schedules';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';

// Every doctor's weekly hours at both branches, kept under 'schedules', and removing one. Hours
// decide the free booking times, so the slots refresh too.

export function useDoctorHours() {
  const result = useQuery({ queryKey: ['schedules', 'all'], queryFn: () => listSchedules() });
  return {
    hours: result.data ?? [],
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

export const useHoursRefresh = () => useRefresh('schedules', 'slots');

export function useRemoveHours() {
  const refresh = useHoursRefresh();
  return useMutation({
    mutationFn: deleteSchedule,
    onSuccess: () => showUndo('Hours removed'),
    onError: (e) => showUndo(errorMessage(e)),
    onSettled: refresh,
  });
}
