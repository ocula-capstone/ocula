import { useSyncExternalStore } from 'react';
import { findConflict, isInactive, VISIT_MINUTES } from '@/features/appointments/rules';
import { manilaToday } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import { agenda, openSlots } from '@/mocks/samples';
import type { Appointment, OpenSlot, VisitStatus } from '@/types/clinic';
import { minutesOf } from '@/features/appointments/days';
import { useBranch } from '@/features/branches/branch-context';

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

const change = (id: string, patch: Partial<Appointment>) =>
  set({ ...state, visits: state.visits.map((v) => (v.id === id ? { ...v, ...patch } : v)) });
const find = (id: string) => state.visits.find((v) => v.id === id);

// The steps below show a message and no Undo: the real API cannot move a visit backward. A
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
  // Only a visit still to happen can be cancelled: never one that is further along or finished.
  if (!before || !['Booked', 'Waiting'].includes(before.status)) return;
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
  const taken = state.visits.some(
    (v) =>
      v.id !== before.id &&
      v.status !== 'Cancelled' &&
      v.branch === before.branch &&
      v.day === before.day &&
      v.time === before.time,
  );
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

// The appointments and open slots of the branch being worked in (every branch for a person with
// none). The one place that rule lives, so a screen cannot show another branch's rows by mistake.
export function useBranchAppointments() {
  const { current } = useBranch();
  const { visits, slots } = useAppointments();
  const mine = <T extends { branch: string }>(rows: T[]) =>
    current ? rows.filter((r) => r.branch === current.code) : rows;
  return { visits: mine(visits), slots: mine(slots) };
}

// Today's appointments at this branch that are still happening or happened (not cancelled or
// missed), in time order: the front desk queue, the doctor's schedule and the day's report.
export function useTodayVisits() {
  const today = manilaToday();
  return useBranchAppointments()
    .visits.filter((v) => v.day === today && !isInactive(v))
    .sort((a, b) => minutesOf(a.time) - minutesOf(b.time));
}
