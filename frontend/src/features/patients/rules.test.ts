import { describe, expect, it } from 'vitest';
import {
  allOrSome,
  examinesPatients,
  groupRows,
  thenBy,
  widestVisit,
  worksFrontDesk,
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
