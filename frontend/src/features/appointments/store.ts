import { useSyncExternalStore } from 'react';
import { findConflict, isInactive, VISIT_MINUTES } from '@/features/appointments/rules';
import { manilaToday } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import { agenda, openSlots } from '@/mocks/samples';
import type { Appointment, OpenSlot } from '@/types/clinic';

// shortcut: the patient side (My appointments, booking online) still keeps visits in memory until it
// switches to /me/appointments (task #12); the staff screens already use the server (useVisits.ts).
interface State {
  visits: Appointment[];
  slots: OpenSlot[];
}
let state: State = { visits: [...agenda], slots: [...openSlots] };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useAppointments = (): State => useSyncExternalStore(subscribe, () => state);

// Counts bookings made in this session, so two made in the same millisecond never share an id.
let bookings = 0;
const slotKey = (branch: string, day: string, time: string) => `${branch} ${day} ${time}`;

// A freed or booked time moves its open slot with it.
const withoutSlot = (slots: OpenSlot[], branch: string, day: string, time: string) =>
  slots.filter((s) => slotKey(s.branch, s.day, s.time) !== slotKey(branch, day, time));

// The open slot a visit leaves behind. Its id includes the time, so a visit moved and then
// cancelled never leaves two slots with the same id.
const freedSlot = (v: Appointment): OpenSlot => ({
  id: `free-${v.id}-${v.day}-${v.time}`,
  branch: v.branch,
  day: v.day,
  time: v.time,
  minutes: VISIT_MINUTES,
});

const find = (id: string) => state.visits.find((v) => v.id === id);

// Cancels a visit, frees its time, and remembers who cancelled and when (today, in Manila).
export function cancelVisit(id: string, by: 'patient' | 'clinic' | 'other') {
  const before = find(id);
  // Only a visit still to happen can be cancelled: never one that is further along or finished.
  if (!before || !['Pending', 'Booked'].includes(before.status)) return;
  set({
    visits: state.visits.map((v) =>
      v.id === id ? { ...v, status: 'Cancelled', cancelledBy: by, cancelledOn: manilaToday() } : v,
    ),
    slots: [...withoutSlot(state.slots, before.branch, before.day, before.time), freedSlot(before)],
  });
  showUndo(`${before.patient}'s visit cancelled`, () => restoreVisit(before));
}

// Undo of a cancel: the visit comes back exactly as it was and takes its time again, unless someone
// booked that time in the meantime (never a double booking).
// shortcut: restores the visit in memory; once appointments use the real API, Undo must re-book
// the same time through the server.
function restoreVisit(before: Appointment) {
  const others = state.visits.filter((v) => v.id !== before.id);
  const taken = findConflict(others, before.branch, before.day, before.time, before.doctor);
  if (taken) {
    showUndo('That time was booked in the meantime. Please book again.');
    return;
  }
  set({
    visits: state.visits.map((v) => (v.id === before.id ? before : v)),
    slots: withoutSlot(state.slots, before.branch, before.day, before.time),
  });
}

interface BookingInput {
  patient: string;
  patientId?: string;
  branch: string;
  service: string;
  doctor: string | null;
  day: string;
  time: string;
}

// Books a new visit, or moves `reschedule` (its old time becomes open again).
export function saveBooking(input: BookingInput, reschedule?: string): Appointment | null {
  const others = state.visits.filter((v) => v.id !== reschedule);
  if (findConflict(others, input.branch, input.day, input.time, input.doctor)) return null;
  const before = reschedule ? find(reschedule) : undefined;
  let nextSlots = withoutSlot(state.slots, input.branch, input.day, input.time);
  // The old time opens up only if it moved, and only if the visit was still holding it.
  const moved = before && (before.day !== input.day || before.time !== input.time);
  if (before && moved && !isInactive(before)) {
    nextSlots = [
      ...withoutSlot(nextSlots, before.branch, before.day, before.time),
      freedSlot(before),
    ];
  }
  const visit: Appointment = before
    ? { ...before, ...input, status: 'Booked' }
    : { id: `a-${Date.now()}-${++bookings}`, ...input, status: 'Booked' };
  set({
    visits: before
      ? state.visits.map((v) => (v.id === before.id ? visit : v))
      : [...state.visits, visit],
    slots: nextSlots,
  });
  showUndo(
    before ? `${visit.patient}'s appointment moved` : `Appointment booked for ${visit.patient}`,
  );
  return visit;
}
