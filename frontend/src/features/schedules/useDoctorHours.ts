import { useMutation, useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { listDoctors, deleteSchedule, listSchedules } from '@/api/schedules';
import { showError, showUndo } from '@/lib/undoToast';
import { useRefresh, loadOf } from '@/lib/useRefresh';

// Every doctor's weekly hours at both branches, kept under 'schedules', and removing one. Hours
// decide the free booking times, so the slots refresh too.

export function useDoctorHours() {
  const result = useQuery({ queryKey: ['schedules', 'all'], queryFn: () => listSchedules() });
  return {
    hours: result.data ?? [],
    ...loadOf(result),
  };
}

export function useRemoveHours() {
  const refresh = useRefresh('hours');
  return useMutation({
    mutationFn: deleteSchedule,
    onSuccess: () => showUndo('Hours removed'),
    onError: (e) => showError(errorMessage(e)),
    onSettled: refresh,
  });
}

// Every doctor the hours can be for: the clinic's doctors, and anyone who already has hours (so an
// edit always shows its doctor).
export function useDoctorChoices() {
  const { hours } = useDoctorHours();
  const { doctors } = usePublicDoctors();
  return [
    ...new Map([...doctors, ...hours.map((h) => h.optometrist)].map((d) => [d.id, d])).values(),
  ];
}

// The days as the hours list says them, Sunday first as the server counts them (0–6).
export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const SLOT_LENGTHS = [15, 20, 30, 45, 60];

// The clinic's doctors as the public site lists them (no sign-in); the hours' doctor choices read
// the same copy.
export function usePublicDoctors() {
  const result = useQuery({ queryKey: ['doctors'], queryFn: listDoctors });
  return { doctors: result.data ?? [], ...loadOf(result) };
}
