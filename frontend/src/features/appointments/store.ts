import { useSyncExternalStore } from 'react';
import { minutesOf } from '@/features/appointments/days';
import { manilaToday } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import { agenda, openSlots } from '@/mocks/data/samples';
import type { Appointment, OpenSlot, VisitStatus } from '@/types/clinic';

// shortcut: the day's visits live in memory (module state) until the appointments API exists, so
// a status change and its Undo survive leaving the page. Replace with a query + mutations then.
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

// A patient booking online can hold this many upcoming visits at once; it limits what a fake
// account can tie up. Staff booking at the desk are not limited.
export const MAX_UPCOMING = 2;
// The visits a patient still has ahead: today or later, and not finished, cancelled or missed.
export const upcomingFor = (
  visits: Appointment[],
  patientId: string,
  today: string,
): Appointment[] =>
  visits.filter(
    (v) =>
      v.patientId === patientId &&
      v.day >= today &&
      ['Booked', 'Waiting', 'In exam', 'Exam done'].includes(v.status),
  );

const SLOT_MINUTES = 30;
const slotKey = (branch: string, day: string, time: string) => `${branch} ${day} ${time}`;
const inactive = (v: Appointment) => v.status === 'Cancelled' || v.status === 'No-show';

// shortcut: every visit lasts this long until services carry their own length.
export const VISIT_MINUTES = 30;
const overlaps = (a: string, b: string) => Math.abs(minutesOf(a) - minutesOf(b)) < VISIT_MINUTES;

// The booked visits on `day` that overlap a visit starting at `time` (cancelled and no-show ones
// free their time).
export const overlapping = (visits: Appointment[], day: string, time: string): Appointment[] =>
  visits.filter((v) => v.day === day && !inactive(v) && overlaps(v.time, time));

// Does `v` block `doctor`? The same time is fine with a different doctor; "Any doctor" (null)
// clashes with everyone, since it could land on any of them.
export const blocks = (v: Appointment, doctor: string | null): boolean =>
  v.doctor === null || doctor === null || v.doctor === doctor;

// Only visits at the same branch can clash: Pasay's 10:00 does not block Taguig's.
export const findConflict = (
  visits: Appointment[],
  branch: string,
  day: string,
  time: string,
  doctor: string | null,
): Appointment | undefined =>
  overlapping(visits, day, time).find((v) => v.branch === branch && blocks(v, doctor));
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
  minutes: SLOT_MINUTES,
});

const change = (id: string, patch: Partial<Appointment>) =>
  set({ ...state, visits: state.visits.map((v) => (v.id === id ? { ...v, ...patch } : v)) });
const find = (id: string) => state.visits.find((v) => v.id === id);

// Every action below shows a message and no Undo: the real API cannot move a visit backward. A
// step only applies when the visit is in one of the `from` statuses, so a status never moves
// backward and a late or repeated trigger does nothing.
function step(
  id: string,
  from: VisitStatus[],
  to: VisitStatus,
  message: (v: Appointment) => string,
) {
  const before = find(id);
  if (!before || !from.includes(before.status)) return;
  change(id, { status: to });
  showUndo(message(before));
}

// The front desk taps Check in: the patient is waiting.
export const checkIn = (id: string) =>
  step(id, ['Booked'], 'Waiting', (v) => `${v.patient} checked in`);

// Automatic: the first auto-refractor reading was added (slip photo or typed numbers).
export const startExam = (id: string) =>
  step(id, ['Waiting'], 'In exam', (v) => `${v.patient}'s exam started`);

// Automatic: the final prescription was saved.
export const finishExam = (id: string) =>
  step(id, ['In exam'], 'Exam done', (v) => `${v.patient}'s exam is done`);

// Staff close the visit by hand, once the exam is done. Payment never does it.
export const completeVisit = (id: string) =>
  step(id, ['Exam done'], 'Completed', (v) => `${v.patient}'s visit completed`);

export const markNoShow = (id: string) =>
  step(id, ['Booked'], 'No-show', (v) => `${v.patient} marked as no-show`);

// Cancels a visit, frees its time, and remembers who cancelled and when (today, in Manila).
export function cancelVisit(id: string, by: 'patient' | 'clinic' | 'other') {
  const before = find(id);
  if (!before) return;
  const slots = state.slots;
  set({
    visits: state.visits.map((v) =>
      v.id === id ? { ...v, status: 'Cancelled', cancelledBy: by, cancelledOn: manilaToday() } : v,
    ),
    slots: [...withoutSlot(slots, before.branch, before.day, before.time), freedSlot(before)],
  });
  showUndo(`${before.patient}'s visit cancelled`);
}

export interface BookingInput {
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
  const slots = state.slots;
  let nextSlots = withoutSlot(slots, input.branch, input.day, input.time);
  // The old time opens up only if it moved, and only if the visit was still holding it.
  const moved = before && (before.day !== input.day || before.time !== input.time);
  if (before && moved && !inactive(before)) {
    nextSlots = [
      ...withoutSlot(nextSlots, before.branch, before.day, before.time),
      freedSlot(before),
    ];
  }
  const visit: Appointment = before
    ? { ...before, ...input, status: 'Booked' }
    : { id: `a-${Date.now()}`, ...input, status: 'Booked' };
  set({
    visits: before
      ? state.visits.map((v) => (v.id === before.id ? visit : v))
      : [...state.visits, visit],
    slots: nextSlots,
  });
  showUndo(before ? `${visit.patient}'s visit moved` : `Visit booked for ${visit.patient}`);
  return visit;
}
