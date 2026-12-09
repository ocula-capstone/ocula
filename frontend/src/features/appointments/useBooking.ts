import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import {
  bookAppointment,
  bookWalkIn,
  listSlots,
  rescheduleAppointment,
  stepAppointment,
  type NewAppointment,
} from '@/api/appointments';
import { errorMessage } from '@/api/client';
import { markBooked } from '@/api/recalls';
import type { BookingPick, BookingSource, BookingStart } from '@/features/appointments/booking';
import { pickSlot, slotGridTimes } from '@/features/appointments/rules';
import { failure } from '@/features/appointments/useVisits';
import { addDays } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';

// Booking on the server: the doctors' free times, saving or moving a visit (the booking window), and
// Add walk-in. Every save refreshes the visit lists and the free times.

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
  // The next days' times load in the background, so picking another day shows them at once.
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!branchId) return;
    for (let i = 1; i <= 6; i++) {
      const next = addDays(day, i);
      void queryClient.prefetchQuery({
        queryKey: ['slots', branchId, next],
        queryFn: () => listSlots(branchId, next),
      });
    }
  }, [queryClient, branchId, day]);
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
export function useSaveVisit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      rescheduleId,
      recallId,
      ...input
    }: NewAppointment & { rescheduleId?: string; recallId?: string }) => {
      if (rescheduleId)
        return rescheduleAppointment(rescheduleId, input.startsAt, input.optometristId);
      const visit = await bookAppointment(input);
      // The server does not close the recall on a booking (only its nightly job does). If this fails
      // the visit is still booked, and that job closes the recall tonight.
      if (recallId) await markBooked(recallId).catch(() => undefined);
      return visit;
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments'] }),
        queryClient.invalidateQueries({ queryKey: ['slots'] }),
        // A booking from a recall closes it.
        queryClient.invalidateQueries({ queryKey: ['recalls'] }),
        // The patient's record lists the visit.
        queryClient.invalidateQueries({ queryKey: ['patients'] }),
      ]),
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
          recallId: start.recallId,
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
  const queryClient = useQueryClient();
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
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['appointments'] }),
        queryClient.invalidateQueries({ queryKey: ['patients'] }),
      ]),
  });
}
