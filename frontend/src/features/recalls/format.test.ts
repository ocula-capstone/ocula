import { describe, expect, it } from 'vitest';
import { dueWords, recallGroup } from '@/features/recalls/format';
import type { Recall } from '@/types/clinic';

const r = (daysOverdue: number, dueDate = '2026-12-14'): Recall => ({
  id: 'r1',
  patientId: 'p1',
  patient: 'Ana Reyes',
  phone: null,
  hasAccount: false,
  reason: 'Annual eye exam',
  dueDate,
  daysOverdue,
  state: 'pending',
  lastContactedOn: null,
});

describe('recall words', () => {
  it('groups by how late the checkup is', () => {
    expect([r(3), r(0), r(-2)].map(recallGroup)).toEqual(['Overdue', 'Due today', 'Upcoming']);
  });

  it('says days under a week, then weeks, and the day when still ahead', () => {
    expect(dueWords(r(1))).toBe('1 day overdue');
    expect(dueWords(r(6))).toBe('6 days overdue');
    expect(dueWords(r(15))).toBe('2 weeks overdue');
    expect(dueWords(r(0))).toBe('due today');
    expect(dueWords(r(-7, '2026-12-14'))).toBe('due Mon, Dec 14');
  });
});
