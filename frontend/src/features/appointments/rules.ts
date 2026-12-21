import type { VisitAction } from '@/api/appointments';
import { minutesOf } from '@/features/appointments/days';
import { manilaMinutes, manilaToday } from '@/lib/dates';
import type { Appointment, OpenSlot, Slot, VisitStatus } from '@/types/clinic';

// The appointment rules, as pure functions of a list of visits or the server's free slots: no
// state, no I/O. The screens use them to show what is free, and the tests call them directly.

// A patient booking online can hold this many pending or confirmed visits at once (the server's
// ONLINE_UPCOMING_CAP; it answers too_many_upcoming past it). Staff booking at the desk are not
// limited.
export const MAX_UPCOMING = 2;

// shortcut: every visit lasts this long until services carry their own length.
const VISIT_MINUTES = 30;

// A visit that still holds a patient's place: not finished, cancelled or missed.
const OPEN_STATUSES: VisitStatus[] = ['Pending', 'Booked', 'Waiting', 'In exam', 'Exam done'];

// Where each step button takes a visit (the server answers 409 invalid_status when it cannot).
export const STEP_TO: Record<VisitAction | 'cancel', VisitStatus> = {
  confirm: 'Booked',
  'check-in': 'Waiting',
  complete: 'Completed',
  'no-show': 'No-show',
  cancel: 'Cancelled',
};

// The desk's next button for a visit (the main job is primary), or null when the step is not the
// desk's: the doctor's, finished, or missed.
const NEXT_STEP: Partial<
  Record<
    VisitStatus,
    { label: string; action: 'confirm' | 'checkIn' | 'complete'; primary: boolean }
  >
> = {
  Pending: { label: 'Confirm', action: 'confirm', primary: true },
  Booked: { label: 'Check in', action: 'checkIn', primary: false },
  'Exam done': { label: 'Complete', action: 'complete', primary: true },
};
// Check-in only on the visit's own day: the server refuses it on any other day.
export const nextStep = (v: Pick<Appointment, 'status' | 'day'>, today: string) =>
  v.status === 'Booked' && v.day !== today ? null : (NEXT_STEP[v.status] ?? null);

// Cancelled and no-show visits free their time.
export const isInactive = (v: Appointment): boolean =>
  v.status === 'Cancelled' || v.status === 'No-show';

// A doctor's own visits, plus those booked for any doctor (someone must still see them), in time
// order and without the cancelled or missed ones; every doctor's with `doctorId` null.
export const doctorsVisits = (visits: Appointment[], doctorId: string | null): Appointment[] =>
  visits
    .filter((v) => !isInactive(v) && (!doctorId || !v.doctorId || v.doctorId === doctorId))
    .sort((a, b) => minutesOf(a.time) - minutesOf(b.time));

// The visits still ahead: today or later, and not finished, cancelled or missed (a patient's own
// list holds only their visits).
export const upcomingOf = (visits: Appointment[], today: string): Appointment[] =>
  visits.filter((v) => v.day >= today && OPEN_STATUSES.includes(v.status));

const overlaps = (a: string, b: string) => Math.abs(minutesOf(a) - minutesOf(b)) < VISIT_MINUTES;

// One cell of the booking window's time grid: "9:30 AM", and whether it can be picked.
export interface GridTime {
  time: string;
  taken: boolean;
  // Already passed today.
  past?: boolean;
}

// The server's slots for one doctor, or for any doctor (null), where a time stays free
// while one of them is free there. The slots come soonest first, so the times do too.
export function slotGridTimes(slots: Slot[], doctorId: string | null, now: Date): GridTime[] {
  const mine = slots.filter((s) => !doctorId || s.doctorId === doctorId);
  return [...new Set(mine.map((s) => s.time))].map((time) => {
    const at = mine.filter((s) => s.time === time);
    return {
      time,
      taken: !at.some((s) => s.available),
      past: at.every((s) => new Date(s.startsAt) <= now),
    };
  });
}

// The free stretches of a day for the one-day list: neighbouring free times that have not passed
// join into one row (free from 9:00 until 11:00 AM), so a quiet day is not 16 rows. A stretch stops
// at any visit on the list (`booked`, its start times) even when another doctor is still free then,
// so the list reads in time order; the booking window shows every free time.
export function openStretches(
  times: GridTime[],
  booked: string[],
  branch: string,
  day: string,
): OpenSlot[] {
  const out: OpenSlot[] = [];
  let prev = -1;
  for (const t of times) {
    if (t.taken || t.past || booked.some((b) => overlaps(b, t.time))) continue;
    const m = minutesOf(t.time);
    const last = out[out.length - 1];
    if (last && m - prev === VISIT_MINUTES) last.minutes += VISIT_MINUTES;
    else
      out.push({
        id: `${branch}-${day}-${t.time}`,
        branch,
        day,
        time: t.time,
        minutes: VISIT_MINUTES,
      });
    prev = m;
  }
  return out;
}

// The slot to book at `time`: that doctor's, or the first free doctor's for "any doctor" (null).
export const pickSlot = (slots: Slot[], time: string, doctorId: string | null): Slot | undefined =>
  slots.find((s) => s.time === time && s.available && (!doctorId || s.doctorId === doctorId));

export interface VisitGroup {
  key: 'attention' | 'confirm' | 'ready' | 'exam' | 'later' | 'done' | 'away';
  title: string;
  visits: Appointment[];
}

const byTime = (a: Appointment, b: Appointment) => minutesOf(a.time) - minutesOf(b.time);

// One day's visits in seven groups, each in its own order: who needs attention now (patients who
// are waiting, by appointment time), which online bookings still need confirming, who is ready to
// complete (exam done, staff close the visit), who is in the exam, who is still to come, who is
// completed, and who is not attending (cancelled and missed). Each group holds one kind of visit,
// and a group with nothing in it is left out. `keepLater` keeps the "later" group even when empty,
// so open slots (shown inside it) still have a place.
export function groupVisits(
  visits: Appointment[],
  day: string,
  today: string,
  keepLater = false,
): VisitGroup[] {
  const waiting = visits.filter((v) => v.status === 'Waiting').sort(byTime);
  const groups: VisitGroup[] = [
    { key: 'attention', title: 'Needs attention now', visits: waiting },
    {
      key: 'confirm',
      title: 'Needs confirming',
      visits: visits.filter((v) => v.status === 'Pending').sort(byTime),
    },
    {
      key: 'ready',
      title: 'Ready to complete',
      visits: visits.filter((v) => v.status === 'Exam done').sort(byTime),
    },
    {
      key: 'exam',
      title: 'In exam',
      visits: visits.filter((v) => v.status === 'In exam').sort(byTime),
    },
    {
      key: 'later',
      title: day === today ? 'Later today' : 'Scheduled',
      visits: visits.filter((v) => v.status === 'Booked').sort(byTime),
    },
    {
      key: 'done',
      title: 'Completed',
      visits: visits.filter((v) => v.status === 'Completed').sort(byTime),
    },
    { key: 'away', title: 'Not attending', visits: visits.filter(isInactive).sort(byTime) },
  ];
  return groups.filter((g) => g.visits.length > 0 || (keepLater && g.key === 'later'));
}

export const countThatHappened = (visits: Appointment[]) =>
  visits.filter((v) => !isInactive(v)).length;
export const countThatDidNot = (visits: Appointment[]) => visits.filter(isInactive).length;

// How many times this patient has missed a visit among the visits given (the days on screen): by
// record id, or by name when a visit has none.
// shortcut: counts only the loaded range, not the patient's whole history; read the full count from
// the patient history (GET /patients/:id/history) if the desk needs it.
export function countNoShows(all: Appointment[], of: Appointment): number {
  const same = (v: Appointment) =>
    of.patientId && v.patientId ? v.patientId === of.patientId : v.patient === of.patient;
  return all.filter((v) => v.status === 'No-show' && same(v)).length;
}

// "Mark as no-show" is offered from 15 minutes after the visit starts. Always on an earlier day,
// never on a later one.
export function canMarkNoShow(v: Appointment, now: Date = new Date()): boolean {
  const today = manilaToday(now);
  if (v.day !== today) return v.day < today;
  return manilaMinutes(now) >= minutesOf(v.time) + 15;
}
