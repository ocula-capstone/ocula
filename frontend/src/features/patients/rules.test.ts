import { describe, expect, it } from 'vitest';
import { thenBy, widestVisit } from '@/features/patients/rules';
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
