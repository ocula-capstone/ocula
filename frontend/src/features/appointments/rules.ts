import type { VisitAction } from '@/api/appointments';
import { minutesOf, from24 } from '@/features/appointments/days';
import type { Appointment, OpenSlot, Slot, VisitStatus } from '@/types/clinic';

// The booking rules, as pure functions of a list of visits or the server's free slots: no state, no
// I/O. The store applies
// them to the live list, the screens use them to show what is free, and the tests call them directly.

// A patient booking online can hold this many upcoming visits at once; it limits what a fake
// account can tie up. Staff booking at the desk are not limited.
export const MAX_UPCOMING = 2;

// shortcut: every visit lasts this long until services carry their own length.
export const VISIT_MINUTES = 30;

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

// Cancelled and no-show visits free their time.
export const isInactive = (v: Appointment): boolean =>
  v.status === 'Cancelled' || v.status === 'No-show';

// The visits a patient still has ahead: today or later, and not finished, cancelled or missed.
export const upcomingFor = (
  visits: Appointment[],
  patientId: string,
  today: string,
): Appointment[] =>
  visits.filter(
    (v) => v.patientId === patientId && v.day >= today && OPEN_STATUSES.includes(v.status),
  );

const overlaps = (a: string, b: string) => Math.abs(minutesOf(a) - minutesOf(b)) < VISIT_MINUTES;

// The booked visits on `day` that overlap a visit starting at `time`.
const overlapping = (visits: Appointment[], day: string, time: string): Appointment[] =>
  visits.filter((v) => v.day === day && !isInactive(v) && overlaps(v.time, time));

// Does `v` block `doctor`? The same time is fine with a different doctor; "Any doctor" (null)
// clashes with everyone, since it could land on any of them.
const blocks = (v: Appointment, doctor: string | null): boolean =>
  v.doctor === null || doctor === null || v.doctor === doctor;

// The visit that makes `time` on `day` unavailable for `doctor` at `branch`, if any. Only visits at
// the same branch can clash: Pasay's 10:00 does not block Taguig's.
export const findConflict = (
  visits: Appointment[],
  branch: string,
  day: string,
  time: string,
  doctor: string | null,
): Appointment | undefined =>
  overlapping(visits, day, time).find((v) => v.branch === branch && blocks(v, doctor));

// shortcut: the clinic day shown in the picker, until branch opening hours exist.
const FIRST = '9:00 AM';
const LAST = '7:30 PM';

// The half-hour times of the clinic day, plus `extra` when a time off the grid was prefilled (an
// open slot at 7:45 PM, or a visit being moved).
export function slotTimes(extra = ''): string[] {
  const out: string[] = [];
  for (let m = minutesOf(FIRST); m <= minutesOf(LAST); m += VISIT_MINUTES) {
    out.push(
      from24(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`),
    );
  }
  if (extra && !out.includes(extra)) out.push(extra);
  return out.sort((a, b) => minutesOf(a) - minutesOf(b));
}

// One cell of the booking window's time grid: "9:30 AM", and whether it can be picked.
export interface GridTime {
  time: string;
  taken: boolean;
  // Already passed today.
  past?: boolean;
}

// Patient side (in memory until task #12): the fixed clinic day, a time taken when a visit clashes.
// `earliest` (minutes since midnight) marks today's passed times.
export const visitGridTimes = (
  visits: Appointment[],
  branch: string,
  day: string,
  doctor: string | null,
  extra = '',
  earliest?: number,
): GridTime[] =>
  slotTimes(extra).map((time) => ({
    time,
    taken: Boolean(findConflict(visits, branch, day, time, doctor)),
    past: earliest !== undefined && minutesOf(time) < earliest,
  }));

// Staff side: the server's slots for one doctor, or for any doctor (null), where a time stays free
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

// How many half-hour times are still free on `day` for `doctor` (null = any doctor). Times before
// `earliest` (minutes since midnight; today's past, for a patient booking online) are not counted.
export const freeCount = (
  visits: Appointment[],
  branch: string,
  day: string,
  doctor: string | null,
  earliest = 0,
): number =>
  slotTimes().filter(
    (t) => minutesOf(t) >= earliest && !findConflict(visits, branch, day, t, doctor),
  ).length;
