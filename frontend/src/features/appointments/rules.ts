import type { VisitAction, QueueStatus } from '@/api/appointments';
import {
  manilaMinutes,
  manilaToday,
  formatShortDate,
  formatWeekday,
  addDays,
  dateToDay,
  dayToDate,
  weekOf,
} from '@/lib/dates';
import type { Role } from '@/types/auth';
import type { Appointment, OpenSlot, Slot, VisitStatus } from '@/types/clinic';
import type { StatusTone } from '@/lib/format';
import { plural } from '@/lib/format';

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
  // The patient did come: checked in, so the exam can still be recorded.
  'undo-no-show': 'Waiting',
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

// Earliest first.
export const byTime = (a: Appointment, b: Appointment) => minutesOf(a.time) - minutesOf(b.time);

// A doctor's own visits, plus those booked for any doctor (someone must still see them), in time
// order and without the cancelled or missed ones; every doctor's with `doctorId` null.
export const doctorsVisits = (visits: Appointment[], doctorId: string | null): Appointment[] =>
  visits
    .filter((v) => !isInactive(v) && (!doctorId || !v.doctorId || v.doctorId === doctorId))
    .sort(byTime);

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
export function openStretches(times: GridTime[], booked: string[], day: string): OpenSlot[] {
  const out: OpenSlot[] = [];
  let prev = -1;
  for (const t of times) {
    if (t.taken || t.past || booked.some((b) => overlaps(b, t.time))) continue;
    const m = minutesOf(t.time);
    const last = out[out.length - 1];
    if (last && m - prev === VISIT_MINUTES) last.minutes += VISIT_MINUTES;
    else out.push({ id: `${day}-${t.time}`, day, time: t.time, minutes: VISIT_MINUTES });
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

// "Undo no-show" is the admin's, for a visit wrongly marked missed (the server allows it any day).
export const canUndoNoShow = (v: Appointment, role: Role | undefined) =>
  v.status === 'No-show' && role === 'admin';

// How the appointment screens say things: the list's summary line, a cancelled visit's note, a day
// in words.

// "Showing all 11 visits today, plus 2 that did not happen." The second part only when some did
// not. `when` finishes the sentence: "today", or "on Fri, Nov 27".
export const summaryLine = (shown: number, away: number, when: string): string =>
  shown === 0
    ? `${plural(away, 'visit')} did not happen ${when}.`
    : `Showing all ${plural(shown, 'visit')} ${when}${away > 0 ? `, plus ${away} that did not happen` : ''}.`;

const WHO = { patient: ' by patient', clinic: ' by clinic', other: '' } as const;

// "Cancelled by patient, Nov 25".
export function cancelNote(v: Appointment): string {
  const who = v.cancelledBy ? WHO[v.cancelledBy] : '';
  const when = v.cancelledOn ? `, ${formatShortDate(v.cancelledOn)}` : '';
  return `Cancelled${who}${when}`;
}

// "today" for today, else "on Fri, Nov 27".
export const dayWords = (day: string, today: string): string =>
  day === today ? 'today' : `on ${formatWeekday(day)}`;

// "4 registered · 1 waiting · 0 in exam · 2 done": a field-work queue at a glance.
export const queueWords = (c: Record<'registered' | 'waiting' | 'in_exam' | 'done', number>) =>
  `${c.registered} registered · ${c.waiting} waiting · ${c.in_exam} in exam · ${c.done} done`;

export const QUEUE_TONE: Record<QueueStatus, StatusTone> = {
  Registered: 'neutral',
  Waiting: 'warning',
  'In exam': 'info',
  Done: 'success',
};

// The Appointments page's date ranges (Day, Week, Month, the next 7 days) and its clock times.

export type Tab = 'Day' | 'Week' | 'Month';
export interface Range {
  from: string;
  to: string;
}

// The days a tab covers around `anchor`: that day, its week, or its calendar month.
export function rangeFor(tab: Tab, anchor: string): Range {
  if (tab === 'Day') return { from: anchor, to: anchor };
  if (tab === 'Week') {
    const w = weekOf(anchor);
    return { from: w[0], to: w[6] };
  }
  const d = dayToDate(anchor);
  return {
    from: dateToDay(new Date(d.getFullYear(), d.getMonth(), 1)),
    to: dateToDay(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
  };
}

// What the staff list shows while no date is picked: today and the six days after it.
export const nextSevenDays = (today: string): Range => ({ from: today, to: addDays(today, 6) });

// Every day from `from` to `to`, both included, oldest first.
export function daysIn({ from, to }: Range): string[] {
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 400; d = addDays(d, 1)) days.push(d);
  return days;
}

// "Wed, Nov 25" for one day, "Nov 23 – Nov 29" for a span.
export const formatRange = ({ from, to }: Range): string =>
  from === to ? formatWeekday(from) : `${formatShortDate(from)} – ${formatShortDate(to)}`;

// "4:30 PM" <-> "16:30", the value of <input type="time">.
export function to24(time: string): string {
  const [, h, m, ap] = /(\d+):(\d+)\s*(AM|PM)/i.exec(time) ?? [];
  if (!h) return '';
  return `${String((Number(h) % 12) + (ap.toUpperCase() === 'PM' ? 12 : 0)).padStart(2, '0')}:${m}`;
}
export function from24(value: string): string {
  const [h, m] = value.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}
// Minutes since midnight, so visits and open slots sort into one timeline.
export const minutesOf = (time: string): number => {
  const [h, m] = to24(time).split(':').map(Number);
  return h * 60 + m;
};
// "9:00 AM" plus 120 minutes is "11:00 AM".
export const addMinutes = (time: string, n: number): string => {
  const m = minutesOf(time) + n;
  return from24(`${Math.floor(m / 60)}:${m % 60}`);
};
