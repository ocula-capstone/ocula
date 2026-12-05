import { BookingModal } from '@/features/appointments/BookingModal';
import type { BookingPick, BookingSource, BookingStart } from '@/features/appointments/booking';
import { findConflict, freeCount, visitGridTimes } from '@/features/appointments/rules';
import { saveBooking, useAppointments } from '@/features/appointments/store';
import { useAuth } from '@/features/auth/auth-context';
import { manilaMinutes, manilaToday } from '@/lib/dates';
import { branches } from '@/mocks/branches';
import type { Appointment } from '@/types/clinic';

// A patient booking a new visit for themselves, or moving one of theirs (`visit`), from any of
// their pages. It fills in who is booking, today and the branches to choose from.
// shortcut: books into the in-memory list (store.ts); task #12 moves it to the server's slots and
// /me/appointments.
export function SelfBookingModal({ visit, onClose }: { visit?: Appointment; onClose: () => void }) {
  const { user } = useAuth();
  const today = manilaToday();
  const patient = user?.fullName ?? '';
  // Visits are matched on the record id, never the name: two patients can share a name.
  const patientId = user?.patientId ?? user?.id ?? '';
  const start: BookingStart = visit
    ? {
        day: visit.day,
        time: visit.time,
        patient,
        patientId,
        branch: visit.branch,
        service: visit.service,
        doctor: visit.doctor,
        rescheduleId: visit.id,
      }
    : { patient, patientId, day: today };
  return (
    <BookingModal
      self
      start={start}
      today={today}
      branchChoices={branches}
      description="Your visit is confirmed as soon as you book."
      useSource={useMemoryTimes}
      onClose={onClose}
    />
  );
}

// The fixed clinic day minus the visits in memory. A new visit is for any doctor and a visit being
// moved keeps its own; today's passed times and full days cannot be picked.
function useMemoryTimes(start: BookingStart, pick: BookingPick): BookingSource {
  const { visits } = useAppointments();
  const others = visits.filter((v) => v.id !== start.rescheduleId);
  const doctor = start.doctor ?? null;
  const earliestOn = (d: string) => (d === pick.today ? manilaMinutes() : 0);
  const freeOn = (d: string) => freeCount(others, pick.branch, d, doctor, earliestOn(d));
  return {
    times: visitGridTimes(
      others,
      pick.branch,
      pick.day,
      doctor,
      pick.time,
      pick.day === pick.today ? manilaMinutes() : undefined,
    ),
    conflict: Boolean(pick.time && findConflict(others, pick.branch, pick.day, pick.time, doctor)),
    // Under each day: "Full", or "N left" when it is nearly full.
    dayNote: (d) => {
      if (d < pick.today) return null;
      const n = freeOn(d);
      if (n === 0) return { text: 'Full', tone: 'muted' };
      return n <= 3 ? { text: `${n} left`, tone: 'warn' } : null;
    },
    isDisabled: (d) => d < pick.today || freeOn(d) === 0,
    who: doctor,
    saving: false,
    save: async (patient, service) =>
      saveBooking(
        {
          patient: patient.name,
          patientId: patient.id,
          branch: pick.branch,
          service,
          doctor,
          day: pick.day,
          time: pick.time,
        },
        start.rescheduleId,
      )
        ? null
        : 'That time is already booked. Pick another.',
    reset: () => undefined,
  };
}
