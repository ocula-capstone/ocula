import { describe, expect, it } from 'vitest';
import { from24, minutesOf, rangeFor, to24 } from '@/features/appointments/days';

describe('appointment days', () => {
  it('covers a day, a week or a month', () => {
    expect(rangeFor('Month', '2026-02-10')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(rangeFor('Week', '2026-11-26')).toEqual({ from: '2026-11-22', to: '2026-11-28' });
  });
  it('converts times both ways', () => {
    expect(to24('4:30 PM')).toBe('16:30');
    expect(to24('12:05 AM')).toBe('00:05');
    expect(from24('16:30')).toBe('4:30 PM');
    expect(from24('00:05')).toBe('12:05 AM');
    expect(minutesOf('5:45 PM')).toBe(17 * 60 + 45);
  });
});
