import type { AuthUser, Role } from '@/types/auth';
import type { LastVisitWithin, PatientSort, PatientStatus } from '@/api/patients';
import type { PatientSummary } from '@/types/clinic';
import { formatMonthYear, formatShortDate, formatVisitDate } from '@/lib/dates';
import { daysOrWeeks } from '@/lib/format';

// The patient list's filter rules, as pure functions: no state, no I/O.

// The Last visit choices sit inside each other (today is within 7 days, 7 within 30), so several
// picks together are the widest one. undefined when nothing is picked.
export const widestVisit = (picked: LastVisitWithin[]): LastVisitWithin | undefined =>
  (['30d', '7d', 'today'] as const).find((v) => picked.includes(v));

// The order each Sort by choice puts patients in, the same as the server's.
const ORDER: Record<PatientSort, (a: PatientSummary, b: PatientSummary) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  // Newest visit first; never visited goes last.
  recent: (a, b) => (b.lastVisit ?? '').localeCompare(a.lastVisit ?? ''),
  balance: (a, b) => b.balance - a.balance,
  // Soonest recall first; no recall goes last.
  next_recall: (a, b) => (a.nextRecall ?? '9999').localeCompare(b.nextRecall ?? '9999'),
};

// Several Sort by picks: the server orders by the first, and patients it ranks equal (the same
// balance, say) are then ordered by the next picks, in the order they were picked.
// shortcut: ties are broken within the page the server sent, so a tie split across two pages keeps
// the server's order; send every pick once GET /patients accepts several sorts.
export function thenBy(rows: PatientSummary[], sorts: PatientSort[]): PatientSummary[] {
  const [first, ...rest] = sorts;
  if (!first || rest.length === 0) return rows;
  const tie = (a: PatientSummary, b: PatientSummary) => {
    for (const s of rest) {
      const d = ORDER[s](a, b);
      if (d !== 0) return d;
    }
    return 0;
  };
  // Each run of neighbours the first sort ranks equal is reordered on its own; the runs keep their
  // place.
  const out: PatientSummary[] = [];
  let run: PatientSummary[] = [];
  for (const row of rows) {
    if (run.length > 0 && ORDER[first](run[run.length - 1], row) !== 0) {
      out.push(...run.sort(tie));
      run = [];
    }
    run.push(row);
  }
  return [...out, ...run.sort(tie)];
}

// Does the patient fit this Status or Last visit choice? The same tests the server filters with.
const HAS_STATUS: Record<PatientStatus, (p: PatientSummary, today: string) => boolean> = {
  has_balance: (p) => p.balance > 0,
  overdue_recall: (p, today) => Boolean(p.nextRecall && p.nextRecall < today),
  due_today: (p, today) => p.nextRecall === today,
};
const VISIT_DAYS: Record<LastVisitWithin, number> = { today: 0, '7d': 7, '30d': 30 };
const visitedWithin = (p: PatientSummary, v: LastVisitWithin, today: string) =>
  p.lastVisit !== null && daysSince(p.lastVisit, today) <= VISIT_DAYS[v];

interface Groups {
  // The picked home branches' full names, the picked statuses and visit ranges, each in the menu's
  // order.
  branches: string[];
  statuses: PatientStatus[];
  visits: LastVisitWithin[];
  today: string;
}

// With several picks in a filter, the rows are grouped by them in the menu's order: every Pasay
// patient, then every Taguig one; Has balance, then Overdue recall, then Due today; then Last
// visit. A patient who fits several picks goes with the first. Within a group the sort order stays.
// shortcut: groups the page the server sent, so on a later page a group starts again; fine at the
// usual 50 to 100 rows a page.
export function groupRows(rows: PatientSummary[], g: Groups): PatientSummary[] {
  const rank = (i: number) => (i === -1 ? Number.MAX_SAFE_INTEGER : i);
  const keys = (p: PatientSummary) => [
    g.branches.length > 1 ? rank(g.branches.indexOf(p.branch ?? '')) : 0,
    g.statuses.length > 1 ? rank(g.statuses.findIndex((s) => HAS_STATUS[s](p, g.today))) : 0,
    g.visits.length > 1 ? rank(g.visits.findIndex((v) => visitedWithin(p, v, g.today))) : 0,
  ];
  // Array sort keeps equal rows in their order, so the sort within each group is untouched.
  return rows
    .map((p) => ({ p, k: keys(p) }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2])
    .map(({ p }) => p);
}

// Who looks after patient files and their app logins: staff, and the admin (who looks after every
// account). Doctors read files only.
export const managesPatients = (role: Role | undefined) => role === 'staff' || role === 'admin';

// The front desk (booking, new patients, orders and bills, recalls) is staff work.
export const worksFrontDesk = (role: Role | undefined) => role === 'staff';

// Exams are finished by the doctor.
export const examinesPatients = (role: Role | undefined) => role === 'optometrist';

// A final exam or a prescription is corrected by the admin, or by a doctor at its exam's branch (an
// outside prescription by any doctor), as the server checks.
export const correctsRecord = (user: AuthUser | null, branch?: string) =>
  user?.role === 'admin' ||
  (user?.role === 'optometrist' && (!branch || user.branches.some((b) => b.code === branch)));

interface Choice<K extends string = string> {
  value: K;
  label: string;
}

// A filter menu with an "all"/"any" choice first: ticking it clears the specific picks, ticking a
// specific one drops it, and it or nothing ticked means no limit. Unknown values are ignored.
export function allOrSome<K extends string>(all: Choice, choices: Choice<K>[], ticked: string[]) {
  // In the order they were ticked.
  const picked = ticked.flatMap((v) => choices.filter((c) => c.value === v));
  return {
    picked: picked.map((c) => c.value),
    active: picked.length > 0,
    summary: ticked.includes(all.value) ? all.label : picked.map((c) => c.label).join(', ') || null,
    options: [all, ...choices],
    selected: ticked,
    next: (chosen: string[]) =>
      chosen.includes(all.value) && !ticked.includes(all.value)
        ? [all.value]
        : chosen.filter((v) => v !== all.value),
  };
}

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

interface RecallStatus {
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
export const BALANCE_CLASS = 'font-semibold text-danger-ink tabular-nums';
