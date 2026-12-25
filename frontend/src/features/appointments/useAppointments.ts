import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  bookAppointment,
  bookWalkIn,
  listSlots,
  rescheduleAppointment,
  stepAppointment,
  type NewAppointment,
  cancelAppointment,
  listAppointments,
  listMyAppointments,
  markAppointmentContacted,
  type CancelledBy,
  type VisitAction,
  fieldCheckIn,
  getFieldQueue,
} from '@/api/appointments';
import { errorMessage, ApiError } from '@/api/client';
import type { BookingPick, BookingSource, BookingStart } from '@/features/appointments/booking';
import {
  pickSlot,
  slotGridTimes,
  byTime,
  doctorsVisits,
  STEP_TO,
} from '@/features/appointments/rules';
import { addDays, manilaToday } from '@/lib/dates';
import { showUndo, showError } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';
import { branchQuery, useBranch } from '@/features/branches/branchContext';
import type { Appointment } from '@/types/clinic';

// Booking on the server: the doctors' free times, saving or moving a visit (the booking window),
// and Add walk-in. Every save refreshes the visit lists and the free times.

// The free times at `branchId` on `day` (GET /appointments/slots) for one doctor or
// any doctor (null), the doctors scheduled that day, the slot `time` ("9:30 AM") would book, and
// what to show instead of the grid while the times load or when there are none. A doctor who is not
// scheduled that day counts as any doctor, so a reschedule onto another day still shows times.
// Nothing is asked without a branch.
export function useSlotTimes(
  branchId: string | undefined,
  day: string,
  doctorId: string | null,
  time: string,
) {
  const result = useQuery({
    queryKey: ['slots', branchId, day],
    queryFn: () => listSlots(branchId ?? '', day),
    enabled: Boolean(branchId),
  });
  const slots = result.data ?? [];
  const doctors = [...new Map(slots.map((s) => [s.doctorId, s.doctor]))].map(([id, name]) => ({
    id,
    name,
  }));
  const doctor = doctors.some((d) => d.id === doctorId) ? doctorId : null;
  return {
    times: slotGridTimes(slots, doctor, new Date()),
    doctors,
    doctor,
    chosen: time ? pickSlot(slots, time, doctor) : undefined,
    isLoading: result.isLoading,
    notice: !branchId
      ? 'Choose the branch you are working in first.'
      : result.isLoading
        ? 'Loading times…'
        : result.error
          ? // The server's reason when it gave one (booking_disabled: "Online booking is closed…").
            errorMessage(result.error)
          : slots.length === 0
            ? 'No doctors are scheduled at this branch on this day.'
            : undefined,
  };
}

// Books a visit on the server, or moves `rescheduleId` to the new time, then refreshes the visit
// lists and the free times. The caller shows the outcome (the booking window's done card, or its
// error).
function useSaveVisit() {
  const refresh = useRefresh('booking');
  return useMutation({
    // The server closes the patient's open recalls on a booking.
    mutationFn: ({ rescheduleId, ...input }: NewAppointment & { rescheduleId?: string }) =>
      rescheduleId
        ? rescheduleAppointment(rescheduleId, input.startsAt, input.optometristId)
        : bookAppointment(input),
    onSettled: refresh,
  });
}

// The booking window's times and save, on the server's free slots at `branchId`: one doctor or any
// doctor (a visit being moved starts on its own), days before today closed. Saving books (POST) or
// moves (PATCH) the visit; the server's refusal comes back as the message to show.
export function useSlotBooking(
  branchId: string | undefined,
  start: BookingStart,
  pick: BookingPick,
): BookingSource {
  const [doctorId, setDoctorId] = useState<string | null>(start.doctorId ?? null);
  const slots = useSlotTimes(branchId, pick.day, doctorId, pick.time);
  // The next days' times load in the background, so picking another day shows them at once.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!branchId) return;
    for (let i = 1; i <= 6; i++) {
      const next = addDays(pick.day, i);
      void queryClient.prefetchQuery({
        queryKey: ['slots', branchId, next],
        queryFn: () => listSlots(branchId, next),
      });
    }
  }, [queryClient, branchId, pick.day]);
  const saving = useSaveVisit();
  return {
    times: slots.times,
    conflict: Boolean(pick.time && !slots.isLoading && !slots.chosen),
    notice: slots.notice,
    isDisabled: (d) => d < pick.today,
    doctors: slots.doctors,
    doctorId: slots.doctor,
    onDoctor: setDoctorId,
    // Once saved, the doctor the server gave the visit (the slot itself is no longer free).
    who: saving.data?.doctor ?? slots.chosen?.doctor ?? null,
    saving: saving.isPending,
    save: async (patient, service) => {
      const slot = slots.chosen;
      if (!patient.id || !branchId || !slot) return 'Pick a time to continue.';
      try {
        await saving.mutateAsync({
          rescheduleId: start.rescheduleId,
          patientId: patient.id,
          branchId,
          startsAt: slot.startsAt,
          optometristId: slot.doctorId,
          reason: service,
        });
        return null;
      } catch (e) {
        return failure(e);
      }
    },
    reset: saving.reset,
  };
}

// Add walk-in: books the visit for now and checks the patient in, so they join today's queue as
// Waiting. If the check-in fails the visit stays Booked, and the desk checks them in from the list.
export function useWalkIn() {
  const refresh = useRefresh('walkIn');
  return useMutation({
    mutationFn: async (visit: Parameters<typeof bookWalkIn>[0]) => {
      const booked = await bookWalkIn(visit);
      const checkedIn = await stepAppointment(booked.id, 'check-in').then(
        () => true,
        () => false,
      );
      return { booked, checkedIn };
    },
    onSuccess: ({ booked, checkedIn }) =>
      showUndo(
        checkedIn
          ? `${booked.patient} checked in as a walk-in`
          : `${booked.patient} booked as a walk-in; check them in from the list`,
      ),
    onSettled: refresh,
  });
}

// The visits on the server: the lists (GET /appointments, the patient's own) and the step buttons
// (one POST each, shown at once). Booking is above. Lists are refetched after every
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
    // The rows already on screen stay while another range loads.
    ...branchQuery('appointments', current?.id, range.from, range.to, range.open ?? false),
    queryFn: () => listAppointments({ ...range, branchId: current?.id }),
  });
  return {
    visits: result.data ?? [],
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

// Every checked-in visit at this branch, whatever its day (a no-show the admin undid stays on its own
// day, and the server still takes its exam).
export function useWaitingVisits() {
  const { current } = useBranch();
  return (
    useQuery({
      ...branchQuery('appointments', current?.id, 'waiting'),
      queryFn: () => listAppointments({ branchId: current?.id, waiting: true }),
    }).data ?? []
  );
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
  return { ...rest, visits: doctorsVisits(visits, null) };
}

// Tomorrow's open visits at this branch, in time order: the To call list's reminder calls.
export function useTomorrowVisits() {
  const tomorrow = addDays(manilaToday(), 1);
  const { visits, ...rest } = useVisits({ from: tomorrow, to: tomorrow, open: true });
  return { ...rest, visits: [...visits].sort(byTime) };
}

// What the toast says once the server accepted a step.
const DONE: Record<VisitAction | 'cancel', (v: Appointment) => string> = {
  confirm: (v) => `${v.patient}'s visit confirmed`,
  'check-in': (v) => `${v.patient} checked in`,
  complete: (v) => `${v.patient}'s visit completed`,
  'no-show': (v) => `${v.patient} marked as no-show`,
  'undo-no-show': (v) => `${v.patient} is Waiting again`,
  cancel: (v) => `${v.patient}'s visit cancelled`,
};

// What to tell the desk when the server refused a step, a booking or a reschedule: the shared rule,
// except a 409 invalid_status saying the status no longer fits ("Only pending… can be…", "already
// closed": someone else moved this visit), said in the desk's words. Time rules keep the server's.
const failure = (e: unknown) =>
  e instanceof ApiError && e.code === 'invalid_status' && /^Only |already closed/.test(e.message)
    ? 'That visit has changed, so this was not saved. The list was refreshed.'
    : errorMessage(e);

type StepInput = { v: Appointment; action: VisitAction | 'cancel'; by?: CancelledBy };

// The step buttons: the row moves to its new status at once, while one POST tells the server; then
// the toast says what happened and the list is refreshed. The server decides whether the step is
// allowed: a refused one (409 invalid_status) puts every list back as it was. `cancelled` is the
// caller's own cancel toast (the patient's page speaks to them).
export function useVisitActions({ cancelled }: { cancelled?: string } = {}) {
  const queryClient = useQueryClient();
  const refresh = useRefresh('visit');
  const refreshVisits = useRefresh('visitList');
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
      showUndo(action === 'cancel' && cancelled ? cancelled : DONE[action](v)),
    onError: (e, _, ctx) => {
      ctx?.before.forEach(([key, list]) => queryClient.setQueryData(key, list));
      showError(failure(e));
    },
    onSettled: refresh,
  });
  // The "called" mark changes no status, so nothing moves at once: the toast, then the refetch.
  const called = useMutation({
    mutationFn: (v: Appointment) => markAppointmentContacted(v.id),
    onSuccess: (_, v) => showUndo(`${v.patient} marked as called`),
    onError: (e) => showError(failure(e)),
    onSettled: refreshVisits,
  });
  const step = (action: VisitAction) => (v: Appointment) => mutate({ v, action });
  return {
    confirm: step('confirm'),
    checkIn: step('check-in'),
    complete: step('complete'),
    noShow: step('no-show'),
    undoNoShow: step('undo-no-show'),
    cancel: (v: Appointment, by: CancelledBy) => mutate({ v, action: 'cancel', by }),
    markCalled: called.mutate,
    isCalling: called.isPending,
  };
}

// A company's queue for today, kept under 'field-work'; nothing is asked until a company is picked.
// It reloads every 30 s: on site the doctor starts exams on another device.
export const useFieldQueue = (companyId: string) =>
  useQuery({
    queryKey: ['field-work', companyId],
    queryFn: () => getFieldQueue(companyId),
    enabled: companyId !== '',
    refetchInterval: 30_000,
  });

// Checks a patient in at the company, for the branch picked in the branch menu. The visit joins
// the day's appointments, and a walk-in gets the company on their file.
export function useFieldCheckIn(companyId: string) {
  const { current } = useBranch();
  const refresh = useRefresh('visit');
  return useMutation({
    mutationFn: ({ id }: { id: string; name: string }) =>
      fieldCheckIn({ companyId, patientId: id, branchId: current?.id ?? '' }),
    onSuccess: (_, { name }) => showUndo(`${name} checked in`),
    onError: (e) => showError(errorMessage(e)),
    onSettled: refresh,
  });
}
