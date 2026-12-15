import { useMutation, useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { listDoctors } from '@/api/catalog';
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

// Every doctor the hours can be for: the clinic's doctors, and anyone who already has hours (so an
// edit always shows its doctor).
export function useDoctorChoices() {
  const { hours } = useDoctorHours();
  const { data = [] } = useQuery({ queryKey: ['doctors'], queryFn: listDoctors });
  return [...new Map([...data, ...hours.map((h) => h.optometrist)].map((d) => [d.id, d])).values()];
}
