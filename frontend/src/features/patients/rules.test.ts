import { describe, expect, it } from 'vitest';
import { groupRows, thenBy, widestVisit } from '@/features/patients/rules';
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
