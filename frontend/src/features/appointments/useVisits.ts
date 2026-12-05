import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  bookAppointment,
  cancelAppointment,
  listAppointments,
  listSlots,
  stepAppointment,
  type CancelledBy,
  type VisitAction,
} from '@/api/appointments';
import { ApiError } from '@/api/client';
import { minutesOf } from '@/features/appointments/days';
import { isInactive } from '@/features/appointments/rules';
import { useBranch } from '@/features/branches/branch-context';
import { manilaToday } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import type { Appointment } from '@/types/clinic';

// The staff side of appointments: the visits come from the server (GET /appointments) and every step
// button is one POST. The list is refetched after each step, so the screen always shows what the
// server holds, including a change another person made.

export interface VisitRange {
  from: string;
  to: string;
}

// The visits in `range` at the branch being worked in (every branch for a person with none).
export function useVisits(range: VisitRange) {
  const { current } = useBranch();
  const result = useQuery({
    queryKey: ['appointments', current?.id ?? 'all', range.from, range.to],
    queryFn: () => listAppointments({ ...range, branchId: current?.id }),
    // The rows already on screen stay while another range loads.
    placeholderData: keepPreviousData,
  });
  return {
    visits: result.data ?? [],
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

// Today's visits at this branch that are still happening or happened (not cancelled or missed), in
// time order: the front desk queue, the doctor's schedule and the day's report.
export function useTodayVisits() {
  const today = manilaToday();
  const { visits, ...rest } = useVisits({ from: today, to: today });
  return {
    ...rest,
    visits: visits
      .filter((v) => !isInactive(v))
      .sort((a, b) => minutesOf(a.time) - minutesOf(b.time)),
  };
}

// What the toast says once the server accepted a step.
const DONE: Record<VisitAction | 'cancel', (v: Appointment) => string> = {
  confirm: (v) => `${v.patient}'s visit confirmed`,
  'check-in': (v) => `${v.patient} checked in`,
  complete: (v) => `${v.patient}'s visit completed`,
  'no-show': (v) => `${v.patient} marked as no-show`,
  cancel: (v) => `${v.patient}'s visit cancelled`,
};

// The free times of every doctor scheduled at `branchId` on `day`. Nothing is asked without a
// branch (a patient booking, which still uses the in-memory list until task #12).
export function useSlots(branchId: string | undefined, day: string) {
  const result = useQuery({
    queryKey: ['slots', branchId, day],
    queryFn: () => listSlots(branchId ?? '', day),
    enabled: Boolean(branchId),
  });
  return { slots: result.data ?? [], isLoading: result.isLoading, error: result.error };
}

// Books a visit on the server, then refreshes the visit lists and the free times. The caller shows
// the outcome (the booking window's done card, or its error).
export function useBookVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: bookAppointment,
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments'] }),
        queryClient.invalidateQueries({ queryKey: ['slots'] }),
      ]),
  });
}

// What to tell the desk when the server refused (its own message for slot_taken, patient_busy and
// the rest).
export const failure = (e: unknown) =>
  // 409: someone else already moved this visit, so the step no longer fits.
  e instanceof ApiError && e.code === 'invalid_status'
    ? 'That visit has changed, so the step was not applied. The list was refreshed.'
    : e instanceof ApiError
      ? e.message
      : 'Something went wrong. Please try again.';

// The step buttons: each sends one POST, then tells the desk what happened and refreshes the list.
// The server decides whether the step is allowed (a wrong one answers 409 invalid_status).
export function useVisitActions() {
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: ({
      v,
      action,
      by,
    }: {
      v: Appointment;
      action: VisitAction | 'cancel';
      by?: CancelledBy;
    }) =>
      action === 'cancel' ? cancelAppointment(v.id, by ?? 'clinic') : stepAppointment(v.id, action),
    onSuccess: (_, { v, action }) => showUndo(DONE[action](v)),
    onError: (e) => showUndo(failure(e)),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['appointments'] }),
  });
  const step = (action: VisitAction) => (v: Appointment) => mutate({ v, action });
  return {
    confirm: step('confirm'),
    checkIn: step('check-in'),
    complete: step('complete'),
    noShow: step('no-show'),
    cancel: (v: Appointment, by: CancelledBy) => mutate({ v, action: 'cancel', by }),
  };
}
