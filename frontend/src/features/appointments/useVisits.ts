import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelAppointment,
  listAppointments,
  listMyAppointments,
  markAppointmentContacted,
  stepAppointment,
  type CancelledBy,
  type VisitAction,
} from '@/api/appointments';
import { ApiError, errorMessage } from '@/api/client';
import { minutesOf } from '@/features/appointments/days';
import { isInactive, STEP_TO } from '@/features/appointments/rules';
import { useAuth } from '@/features/auth/authContext';
import { keepSameBranch, useBranch } from '@/features/branches/branchContext';
import { addDays, manilaToday } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import type { Appointment } from '@/types/clinic';

// The visits on the server: the lists (GET /appointments, the patient's own) and the step buttons
// (one POST each, shown at once). Booking lives in useBooking. Lists are refetched after every
// change, so the screen ends up showing what the server holds, including another person's change.

interface VisitRange {
  from: string;
  to: string;
  // Only visits still open (not completed, cancelled or no-show).
  open?: boolean;
}

// The visits in `range` at the branch being worked in (every branch for a person with none).
export function useVisits(range: VisitRange) {
  const { current } = useBranch();
  const result = useQuery({
    queryKey: ['appointments', current?.id ?? 'all', range.from, range.to, range.open ?? false],
    queryFn: () => listAppointments({ ...range, branchId: current?.id }),
    // The rows already on screen stay while another range loads.
    placeholderData: keepSameBranch(current?.id ?? 'all'),
  });
  return {
    visits: result.data ?? [],
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

// The signed-in patient's own visits (GET /me/appointments): upcoming soonest first, then past.
// Kept under 'appointments' so a cancel, booking or move refreshes it like the staff lists.
export function useMyVisits() {
  const result = useQuery({ queryKey: ['appointments', 'mine'], queryFn: listMyAppointments });
  return {
    upcoming: result.data?.upcoming ?? [],
    past: result.data?.past ?? [],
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

// Tomorrow's open visits at this branch, in time order: the To call list's reminder calls.
export function useTomorrowVisits() {
  const tomorrow = addDays(manilaToday(), 1);
  const { visits, ...rest } = useVisits({ from: tomorrow, to: tomorrow, open: true });
  return { ...rest, visits: [...visits].sort((a, b) => minutesOf(a.time) - minutesOf(b.time)) };
}

// What the toast says once the server accepted a step.
const DONE: Record<VisitAction | 'cancel', (v: Appointment) => string> = {
  confirm: (v) => `${v.patient}'s visit confirmed`,
  'check-in': (v) => `${v.patient} checked in`,
  complete: (v) => `${v.patient}'s visit completed`,
  'no-show': (v) => `${v.patient} marked as no-show`,
  cancel: (v) => `${v.patient}'s visit cancelled`,
};

// What to tell the desk when the server refused a step, a booking or a reschedule: the shared rule,
// except a 409 invalid_status (someone else already moved this visit), said in the desk's words.
export const failure = (e: unknown) =>
  e instanceof ApiError && e.code === 'invalid_status'
    ? 'That visit has changed, so this was not saved. The list was refreshed.'
    : errorMessage(e);

type StepInput = { v: Appointment; action: VisitAction | 'cancel'; by?: CancelledBy };

// The step buttons: the row moves to its new status at once, while one POST tells the server; then
// the toast says what happened and the list is refreshed. The server decides whether the step is
// allowed: a refused one (409 invalid_status) puts every list back as it was.
export function useVisitActions() {
  const queryClient = useQueryClient();
  // A patient's only step is cancelling their own visit, so the toast speaks to them.
  const isPatient = useAuth().user?.role === 'patient';
  const { mutate } = useMutation({
    mutationFn: ({ v, action, by }: StepInput) =>
      action === 'cancel' ? cancelAppointment(v.id, by ?? 'clinic') : stepAppointment(v.id, action),
    onMutate: async ({ v, action, by }: StepInput) => {
      // A refetch already on its way would land the old status over the new one.
      await queryClient.cancelQueries({ queryKey: ['appointments'] });
      const before = queryClient.getQueriesData<Appointment[]>({ queryKey: ['appointments'] });
      const moved: Partial<Appointment> = {
        status: STEP_TO[action],
        ...(action === 'cancel' && { cancelledBy: by ?? 'clinic', cancelledOn: manilaToday() }),
      };
      // Only the visit lists move at once; the patient's own (upcoming and past) refetches after.
      queryClient.setQueriesData<Appointment[]>({ queryKey: ['appointments'] }, (list) =>
        Array.isArray(list) ? list.map((x) => (x.id === v.id ? { ...x, ...moved } : x)) : list,
      );
      return { before };
    },
    onSuccess: (_, { v, action }) =>
      showUndo(isPatient ? 'Your visit was cancelled' : DONE[action](v)),
    onError: (e, _, ctx) => {
      ctx?.before.forEach(([key, list]) => queryClient.setQueryData(key, list));
      showUndo(failure(e));
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments'] }),
        // The patient's record lists the visit.
        queryClient.invalidateQueries({ queryKey: ['patients'] }),
      ]),
  });
  // The "called" mark changes no status, so nothing moves at once: the toast, then the refetch.
  const called = useMutation({
    mutationFn: (v: Appointment) => markAppointmentContacted(v.id),
    onSuccess: (_, v) => showUndo(`${v.patient} marked as called`),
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
    markCalled: called.mutate,
    isCalling: called.isPending,
  };
}
