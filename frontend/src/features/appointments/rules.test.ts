import { describe, expect, it } from 'vitest';
import { findConflict, upcomingFor } from '@/features/appointments/rules';
import type { Appointment } from '@/types/clinic';

const visit = (over: Partial<Appointment>): Appointment => ({
  id: 'a1',
  patient: 'Ana Reyes',
  branch: 'PASAY',
  day: '2026-11-26',
  time: '6:30 PM',
  service: 'Eye exam',
  doctor: 'Dr. Ben Lim',
  status: 'Booked',
  ...over,
});

describe('findConflict', () => {
  const visits = [visit({})];
  it('blocks the same doctor at the same time', () => {
    expect(findConflict(visits, 'PASAY', '2026-11-26', '6:30 PM', 'Dr. Ben Lim')).toBeDefined();
  });
  it('blocks any start closer than a visit length, but not one right after', () => {
    expect(findConflict(visits, 'PASAY', '2026-11-26', '6:45 PM', 'Dr. Ben Lim')).toBeDefined();
    expect(findConflict(visits, 'PASAY', '2026-11-26', '6:15 PM', 'Dr. Ben Lim')).toBeDefined();
    expect(findConflict(visits, 'PASAY', '2026-11-26', '7:00 PM', 'Dr. Ben Lim')).toBeUndefined();
    expect(findConflict(visits, 'PASAY', '2026-11-26', '6:00 PM', 'Dr. Ben Lim')).toBeUndefined();
  });
  it('allows another doctor, another time or another day', () => {
    expect(
      findConflict(visits, 'PASAY', '2026-11-26', '6:30 PM', 'Dr. Olivia Reyes'),
    ).toBeUndefined();
    expect(findConflict(visits, 'PASAY', '2026-11-26', '7:00 PM', 'Dr. Ben Lim')).toBeUndefined();
    expect(findConflict(visits, 'PASAY', '2026-11-27', '6:30 PM', 'Dr. Ben Lim')).toBeUndefined();
  });
  it('treats "Any doctor" as clashing with everyone, both ways', () => {
    expect(findConflict(visits, 'PASAY', '2026-11-26', '6:30 PM', null)).toBeDefined();
    expect(
      findConflict([visit({ doctor: null })], 'PASAY', '2026-11-26', '6:30 PM', 'Dr. Ben Lim'),
    ).toBeDefined();
  });
  it('only clashes within the same branch', () => {
    expect(findConflict(visits, 'TAGUIG', '2026-11-26', '6:30 PM', null)).toBeUndefined();
  });
  it('ignores cancelled and no-show visits', () => {
    expect(
      findConflict([visit({ status: 'Cancelled' })], 'PASAY', '2026-11-26', '6:30 PM', null),
    ).toBeUndefined();
    expect(
      findConflict([visit({ status: 'No-show' })], 'PASAY', '2026-11-26', '6:30 PM', null),
    ).toBeUndefined();
  });
});

describe('upcomingFor', () => {
  it('counts a patient’s visits from today on, and nothing finished, cancelled or missed', () => {
    const mine = (over: Partial<Appointment>) =>
      visit({ patientId: 'P-1', day: '2026-11-27', ...over });
    const visits = [
      mine({ id: '1' }),
      mine({ id: '2', day: '2026-11-26' }), // today counts
      mine({ id: '3', day: '2026-11-25' }), // yesterday
      mine({ id: '4', status: 'Cancelled' }),
      mine({ id: '5', status: 'No-show' }),
      mine({ id: '6', status: 'Completed' }),
      mine({ id: '7', patientId: 'P-2' }), // same name, different record
    ];
    expect(upcomingFor(visits, 'P-1', '2026-11-26').map((v) => v.id)).toEqual(['1', '2']);
  });
});
