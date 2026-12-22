import type { Role } from '@/types/auth';
import type { LastVisitWithin, PatientSort, PatientStatus } from '@/api/patients';
import { daysSince } from '@/features/patients/format';
import type { PatientSummary } from '@/types/clinic';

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
