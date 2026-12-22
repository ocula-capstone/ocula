import { describe, expect, it } from 'vitest';
import {
  allOrSome,
  examinesPatients,
  groupRows,
  thenBy,
  widestVisit,
  worksFrontDesk,
  daysSince,
  formatBirthDate,
  formatLastVisit,
  recallStatus,
} from '@/features/patients/rules';
import type { PatientSummary } from '@/types/clinic';

const p = (name: string, balance: number, lastVisit: string | null = null): PatientSummary => ({
  id: name,
  code: name,
  name,
  phone: null,
  lastVisit,
  nextRecall: null,
  branch: null,
  balance,
  visits: 0,
});

describe('widestVisit', () => {
  it('covers several Last visit picks with the widest, and nothing with none', () => {
    expect(widestVisit(['today', '30d'])).toBe('30d');
    expect(widestVisit(['today'])).toBe('today');
    expect(widestVisit([])).toBeUndefined();
  });
});

describe('thenBy', () => {
  it('orders equal balances by name and keeps the server order between balances', () => {
    const page = [p('Cruz', 500), p('Abad', 500), p('Bato', 100), p('Diaz', 0)];
    expect(thenBy(page, ['balance', 'name']).map((x) => x.name)).toEqual([
      'Abad',
      'Cruz',
      'Bato',
      'Diaz',
    ]);
  });

  it('leaves the page alone with one sort', () => {
    const page = [p('Cruz', 500), p('Abad', 500)];
    expect(thenBy(page, ['balance'])).toBe(page);
  });
});

describe('groupRows', () => {
  const today = '2026-12-05';
  const none = { branches: [], statuses: [], visits: [], today };
  const at = (name: string, branch: string, balance = 0, nextRecall: string | null = null) => ({
    ...p(name, balance),
    branch,
    nextRecall,
  });

  it('puts every Pasay patient before every Taguig one, keeping the order within each', () => {
    const rows = [at('A', 'Taguig'), at('B', 'Pasay'), at('C', 'Taguig'), at('D', 'Pasay')];
    const out = groupRows(rows, { ...none, branches: ['Pasay', 'Taguig'] });
    expect(out.map((x) => x.name)).toEqual(['B', 'D', 'A', 'C']);
  });

  it('groups statuses in the menu order; a patient fitting two goes with the first', () => {
    const rows = [
      at('Due', 'Pasay', 0, today),
      at('Both', 'Pasay', 500, '2026-12-01'),
      at('Over', 'Pasay', 0, '2026-12-01'),
    ];
    const out = groupRows(rows, {
      ...none,
      statuses: ['has_balance', 'overdue_recall', 'due_today'],
    });
    expect(out.map((x) => x.name)).toEqual(['Both', 'Over', 'Due']);
  });

  it('leaves the rows alone with one pick or none', () => {
    const rows = [at('A', 'Taguig'), at('B', 'Pasay')];
    expect(groupRows(rows, { ...none, branches: ['Pasay'] })).toEqual(rows);
  });
});

describe('allOrSome', () => {
  const ANY = { value: 'any', label: 'Any status' };
  const CHOICES = [
    { value: 'has_balance', label: 'Has balance' },
    { value: 'due_today', label: 'Due today' },
  ];

  it('nothing ticked, or only the "any" choice, is no limit', () => {
    expect(allOrSome(ANY, CHOICES, [])).toMatchObject({ picked: [], active: false, summary: null });
    expect(allOrSome(ANY, CHOICES, ['any'])).toMatchObject({
      picked: [],
      active: false,
      summary: 'Any status',
    });
  });

  it('lists the specific picks in words and ignores values it does not know', () => {
    const f = allOrSome(ANY, CHOICES, ['due_today', 'has_balance', 'stale']);
    expect(f.picked).toEqual(['due_today', 'has_balance']);
    expect(f).toMatchObject({ active: true, summary: 'Due today, Has balance' });
  });

  it('ticking "any" clears the picks; ticking a choice drops "any"', () => {
    expect(allOrSome(ANY, CHOICES, ['due_today']).next(['due_today', 'any'])).toEqual(['any']);
    expect(allOrSome(ANY, CHOICES, ['any']).next(['any', 'due_today'])).toEqual(['due_today']);
  });
});

describe('worksFrontDesk and examinesPatients', () => {
  const roles = ['admin', 'staff', 'optometrist', 'patient', undefined] as const;
  it('gives the front desk (booking, new patients, bills) to staff and exams to doctors only', () => {
    expect(roles.map((r) => worksFrontDesk(r))).toEqual([false, true, false, false, false]);
    expect(roles.map((r) => examinesPatients(r))).toEqual([false, false, true, false, false]);
  });
});

const TODAY = '2026-11-25';

describe('formatLastVisit', () => {
  it('says Today for a visit today', () => {
    expect(formatLastVisit('2026-11-25', TODAY)).toBe('Today');
  });

  it('shows month and day for earlier this year', () => {
    expect(formatLastVisit('2026-11-20', TODAY)).toBe('Nov 20');
    expect(formatLastVisit('2026-01-02', TODAY)).toBe('Jan 2');
  });

  it('adds the year for an earlier year', () => {
    expect(formatLastVisit('2025-10-14', TODAY)).toBe('Oct 14, 2025');
  });
});

describe('recallStatus', () => {
  it('is empty when no recall is planned', () => {
    expect(recallStatus(null, TODAY)).toEqual({ text: '—', tone: 'none' });
  });

  it('counts days overdue under a week, then weeks', () => {
    expect(recallStatus('2026-11-24', TODAY)).toEqual({ text: '1 day overdue', tone: 'overdue' });
    expect(recallStatus('2026-11-22', TODAY)).toEqual({ text: '3 days overdue', tone: 'overdue' });
    expect(recallStatus('2026-11-18', TODAY)).toEqual({ text: '1 week overdue', tone: 'overdue' });
    expect(recallStatus('2026-11-04', TODAY)).toEqual({ text: '3 weeks overdue', tone: 'overdue' });
  });

  it('says Due today on the day', () => {
    expect(recallStatus('2026-11-25', TODAY)).toEqual({ text: 'Due today', tone: 'today' });
  });

  it('shows month and year for a recall still to come', () => {
    expect(recallStatus('2027-11-10', TODAY)).toEqual({ text: 'Nov 2027', tone: 'later' });
    expect(recallStatus('2026-12-01', TODAY)).toEqual({ text: 'Dec 2026', tone: 'later' });
  });
});

describe('daysSince', () => {
  it('counts whole calendar days back from today', () => {
    expect(daysSince('2026-11-25', TODAY)).toBe(0);
    expect(daysSince('2026-11-18', TODAY)).toBe(7);
    expect(daysSince('2025-11-25', TODAY)).toBe(365);
  });

  it('is negative for a day still to come', () => {
    expect(daysSince('2026-11-26', TODAY)).toBe(-1);
  });
});

describe('formatBirthDate', () => {
  it('counts a birthday not reached yet this year as one year less', () => {
    expect(formatBirthDate('1992-11-26', TODAY)).toBe('Nov 26, 1992 · 33 years old');
    expect(formatBirthDate('1992-11-25', TODAY)).toBe('Nov 25, 1992 · 34 years old');
    expect(formatBirthDate('2025-03-01', TODAY)).toBe('Mar 1, 2025 · 1 year old');
  });
});
