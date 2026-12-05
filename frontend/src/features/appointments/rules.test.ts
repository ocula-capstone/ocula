import { describe, expect, it } from 'vitest';
import {
  findConflict,
  openStretches,
  pickSlot,
  slotGridTimes,
  upcomingFor,
} from '@/features/appointments/rules';
import type { Appointment, Slot } from '@/types/clinic';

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

describe('slotGridTimes and pickSlot (staff booking on the server slots)', () => {
  const slot = (time: string, doctorId: string, available: boolean): Slot => ({
    startsAt: `2026-12-07T${time === '9:00 AM' ? '09:00' : '09:30'}:00+08:00`,
    time,
    doctorId,
    doctor: doctorId,
    available,
  });
  const slots = [
    slot('9:00 AM', 'ana', false),
    slot('9:00 AM', 'ben', true),
    slot('9:30 AM', 'ana', false),
    slot('9:30 AM', 'ben', false),
  ];
  const before = new Date('2026-12-07T08:00:00+08:00');

  it('keeps a time free for any doctor while one doctor is free then', () => {
    expect(slotGridTimes(slots, null, before)).toEqual([
      { time: '9:00 AM', taken: false, past: false },
      { time: '9:30 AM', taken: true, past: false },
    ]);
  });

  it('shows only the picked doctor and books the first free doctor for any doctor', () => {
    expect(slotGridTimes(slots, 'ana', before)[0].taken).toBe(true);
    expect(pickSlot(slots, '9:00 AM', null)?.doctorId).toBe('ben');
    expect(pickSlot(slots, '9:00 AM', 'ana')).toBeUndefined();
  });

  it('marks times that have passed', () => {
    expect(slotGridTimes(slots, null, new Date('2026-12-07T10:00:00+08:00'))[0].past).toBe(true);
  });
});

describe('openStretches (free rows in the one-day list)', () => {
  it('joins neighbouring free times and skips taken and passed ones', () => {
    const times = [
      { time: '9:00 AM', taken: false, past: true },
      { time: '9:30 AM', taken: false },
      { time: '10:00 AM', taken: false },
      { time: '10:30 AM', taken: true },
      { time: '11:00 AM', taken: false },
      { time: '5:00 PM', taken: false },
    ];
    expect(openStretches(times, [], 'b-1', '2026-12-07').map((s) => [s.time, s.minutes])).toEqual([
      ['9:30 AM', 60],
      ['11:00 AM', 30],
      ['5:00 PM', 30],
    ]);
  });

  it('stops a stretch at a listed visit, even one with another doctor', () => {
    const free = ['9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM'].map((time) => ({
      time,
      taken: false,
    }));
    expect(
      openStretches(free, ['10:00 AM'], 'b-1', '2026-12-07').map((s) => [s.time, s.minutes]),
    ).toEqual([
      ['9:00 AM', 60],
      ['10:30 AM', 60],
    ]);
  });
});
