import { formatMonthYear, formatShortDate } from '@/lib/dates';
import { daysOrWeeks } from '@/lib/format';

// Dates as the patient list prints them. Days are "YYYY-MM-DD" in Manila time; `today` is passed
// in (see manilaToday) so the wording can be tested.

const parts = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return { y, m, d };
};
const dayNumber = (day: string) => {
  const { y, m, d } = parts(day);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

// Whole calendar days from `day` to today: 0 for today, negative for a day still to come.
export const daysSince = (day: string, today: string): number => dayNumber(today) - dayNumber(day);

// "Nov 20" (this year) or "Oct 14, 2025" (an earlier year).
export const formatVisitDate = (day: string, today: string): string =>
  parts(day).y === parts(today).y
    ? formatShortDate(day)
    : `${formatShortDate(day)}, ${parts(day).y}`;

// "Mar 12, 1992 · 34 years old": always with the year, and the age on `today`.
export function formatBirthDate(day: string, today: string): string {
  const b = parts(day);
  const t = parts(today);
  const age = t.y - b.y - (t.m < b.m || (t.m === b.m && t.d < b.d) ? 1 : 0);
  return `${formatShortDate(day)}, ${b.y} · ${age} ${age === 1 ? 'year' : 'years'} old`;
}

// "Today", the day as above, or "No visit yet".
export const formatLastVisit = (day: string | null, today: string): string =>
  !day ? 'No visit yet' : day === today ? 'Today' : formatVisitDate(day, today);

export interface RecallStatus {
  text: string;
  // overdue and today are shown in bold amber; later is plain; none is a dash.
  tone: 'overdue' | 'today' | 'later' | 'none';
}

// "3 weeks overdue", "Due today", "Nov 2027", or a dash when no recall is planned.
export function recallStatus(day: string | null, today: string): RecallStatus {
  if (!day) return { text: '—', tone: 'none' };
  const late = dayNumber(today) - dayNumber(day);
  if (late > 0) return { text: `${daysOrWeeks(late)} overdue`, tone: 'overdue' };
  if (late === 0) return { text: 'Due today', tone: 'today' };
  return { text: formatMonthYear(day), tone: 'later' };
}

// A recall that is overdue or due today stands out in gold; the rest read as plain text.
export const recallClass = (tone: RecallStatus['tone']): string =>
  tone === 'overdue' || tone === 'today' ? 'font-semibold text-warning-ink' : '';

// A balance still owed, the same in the table and on the cards.
export const BALANCE_CLASS = 'font-semibold text-error tabular-nums';

// The patient's record; for a visit not tied to a saved patient, the list searched by their name.
export const recordsLink = (v: { patient: string; patientId?: string }): string =>
  v.patientId
    ? `/staff/patients/${v.patientId}`
    : `/staff/patients?q=${encodeURIComponent(v.patient)}`;

// shortcut: "Book" opens Appointments until a patient can be booked straight from the list.
export const BOOK_PATH = '/staff/appointments';
