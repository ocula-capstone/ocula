import { describe, expect, it } from 'vitest';
import { cancelNote, summaryLine } from '@/features/appointments/format';
import type { Appointment, VisitStatus } from '@/types/clinic';

const TODAY = '2026-11-26';
const v = (
  id: string,
  time: string,
  status: VisitStatus,
  over: Partial<Appointment> = {},
): Appointment => ({
  id,
  patient: `Patient ${id}`,
  branch: 'PASAY',
  day: TODAY,
  time,
  service: 'Eye exam',
  doctor: null,
  status,
  ...over,
});

describe('summaryLine', () => {
  it('says how many visits there are, and how many did not happen only when some did not', () => {
    expect(summaryLine(11, 2, 'today')).toBe(
      'Showing all 11 visits today, plus 2 that did not happen.',
    );
    expect(summaryLine(11, 0, 'today')).toBe('Showing all 11 visits today.');
    expect(summaryLine(1, 0, 'on Fri, Nov 27')).toBe('Showing all 1 visit on Fri, Nov 27.');
  });
  it('does not say "all 0 visits" when only no-shows or cancellations are left', () => {
    expect(summaryLine(0, 1, 'on Tue, Nov 24')).toBe('1 visit did not happen on Tue, Nov 24.');
    expect(summaryLine(0, 2, 'today')).toBe('2 visits did not happen today.');
  });
});

describe('cancelNote', () => {
  it('says who cancelled and when', () => {
    expect(
      cancelNote(
        v('a', '1:00 PM', 'Cancelled', { cancelledBy: 'patient', cancelledOn: '2026-11-25' }),
      ),
    ).toBe('Cancelled by patient, Nov 25');
    expect(
      cancelNote(
        v('b', '1:00 PM', 'Cancelled', { cancelledBy: 'clinic', cancelledOn: '2026-11-25' }),
      ),
    ).toBe('Cancelled by clinic, Nov 25');
    expect(
      cancelNote(
        v('c', '1:00 PM', 'Cancelled', { cancelledBy: 'other', cancelledOn: '2026-11-25' }),
      ),
    ).toBe('Cancelled, Nov 25');
  });
  it('still reads when the date or the reason is missing', () => {
    expect(cancelNote(v('d', '1:00 PM', 'Cancelled', { cancelledBy: 'patient' }))).toBe(
      'Cancelled by patient',
    );
    expect(cancelNote(v('e', '1:00 PM', 'Cancelled'))).toBe('Cancelled');
  });
});
