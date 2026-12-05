import type { LastVisitWithin, PatientSort } from '@/api/patients';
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
