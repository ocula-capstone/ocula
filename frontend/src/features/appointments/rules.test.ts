import { describe, expect, it } from 'vitest';
import {
  canMarkNoShow,
  canUndoNoShow,
  countNoShows,
  doctorsVisits,
  groupVisits,
  nextStep,
  openStretches,
  pickSlot,
  slotGridTimes,
  upcomingOf,
  cancelNote,
  summaryLine,
  from24,
  minutesOf,
  rangeFor,
  to24,
} from '@/features/appointments/rules';
import type { Appointment, Slot, VisitStatus } from '@/types/clinic';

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

describe('upcomingOf', () => {
  it('keeps visits from today on, and nothing finished, cancelled or missed', () => {
    const mine = (over: Partial<Appointment>) => visit({ day: '2026-11-27', ...over });
    const visits = [
      mine({ id: '1' }),
      mine({ id: '2', day: '2026-11-26' }), // today counts
      mine({ id: '3', day: '2026-11-25' }), // yesterday
      mine({ id: '4', status: 'Cancelled' }),
      mine({ id: '5', status: 'No-show' }),
      mine({ id: '6', status: 'Completed' }),
    ];
    expect(upcomingOf(visits, '2026-11-26').map((v) => v.id)).toEqual(['1', '2']);
  });
});

describe('doctorsVisits', () => {
  it("keeps the doctor's own and any-doctor visits, in time order, without cancelled or missed", () => {
    const visits = [
      visit({ id: 'late', doctorId: 'me', time: '6:30 PM' }),
      visit({ id: 'other', doctorId: 'you', time: '5:00 PM' }),
      visit({ id: 'any', time: '5:30 PM' }),
      visit({ id: 'early', doctorId: 'me', time: '9:00 AM' }),
      visit({ id: 'gone', doctorId: 'me', status: 'No-show' }),
    ];
    expect(doctorsVisits(visits, 'me').map((v) => v.id)).toEqual(['early', 'any', 'late']);
    expect(doctorsVisits(visits, null).map((v) => v.id)).toEqual(['early', 'other', 'any', 'late']);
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
    expect(openStretches(times, [], '2026-12-07').map((s) => [s.time, s.minutes])).toEqual([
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
    expect(openStretches(free, ['10:00 AM'], '2026-12-07').map((s) => [s.time, s.minutes])).toEqual(
      [
        ['9:00 AM', 60],
        ['10:30 AM', 60],
      ],
    );
  });
});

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
const ids = (rows: Appointment[]) => rows.map((r) => r.id);

describe('groupVisits', () => {
  const visits = [
    v('booked-late', '3:00 PM', 'Booked'),
    v('booked-early', '1:00 PM', 'Booked'),
    v('ready', '10:00 AM', 'Exam done'),
    v('exam', '10:30 AM', 'In exam'),
    v('wait-late', '11:30 AM', 'Waiting'),
    v('wait-early', '11:00 AM', 'Waiting'),
    v('done-b', '9:30 AM', 'Completed'),
    v('done-a', '9:00 AM', 'Completed'),
    v('gone-b', '12:30 PM', 'Cancelled'),
    v('gone-a', '9:30 AM', 'No-show'),
  ];
  const groups = groupVisits(visits, TODAY, TODAY);

  it('has six groups in order: needs attention, ready to complete, in exam, later today, completed, not attending', () => {
    expect(groups.map((g) => g.title)).toEqual([
      'Needs attention now',
      'Ready to complete',
      'In exam',
      'Later today',
      'Completed',
      'Not attending',
    ]);
  });

  it('needs attention is for waiting patients only, earliest appointment first', () => {
    expect(ids(groups[0].visits)).toEqual(['wait-early', 'wait-late']);
    expect(groups[0].visits.every((x) => x.status === 'Waiting')).toBe(true);
  });

  it('ready to complete has only Exam done visits, and in exam only visits in the exam', () => {
    expect(ids(groups[1].visits)).toEqual(['ready']);
    expect(ids(groups[2].visits)).toEqual(['exam']);
  });

  it('completed is for completed visits only', () => {
    expect(groups[4].visits.every((x) => x.status === 'Completed')).toBe(true);
  });

  it('lists the others by time: booked, completed, then cancelled and no-show together', () => {
    expect(ids(groups[3].visits)).toEqual(['booked-early', 'booked-late']);
    expect(ids(groups[4].visits)).toEqual(['done-a', 'done-b']);
    expect(ids(groups[5].visits)).toEqual(['gone-a', 'gone-b']);
  });

  it('leaves out a group with nothing in it', () => {
    expect(groupVisits([v('x', '1:00 PM', 'Booked')], TODAY, TODAY).map((g) => g.title)).toEqual([
      'Later today',
    ]);
  });

  it('calls the booked group "Scheduled" on a day that is not today', () => {
    const next = groupVisits(
      [v('x', '1:00 PM', 'Booked', { day: '2026-11-27' })],
      '2026-11-27',
      TODAY,
    );
    expect(next.map((g) => g.title)).toEqual(['Scheduled']);
  });
});

describe('countNoShows', () => {
  it('counts one patient’s no-shows across every day, by record id', () => {
    const all = [
      v('1', '9:00 AM', 'No-show', { patientId: 'P-1', day: '2026-11-20' }),
      v('2', '9:00 AM', 'No-show', { patientId: 'P-1' }),
      v('3', '9:00 AM', 'No-show', { patientId: 'P-2' }),
      v('4', '9:00 AM', 'Completed', { patientId: 'P-1' }),
    ];
    expect(countNoShows(all, all[1])).toBe(2);
    expect(countNoShows(all, all[2])).toBe(1);
  });

  it('falls back to the name when a visit has no record id', () => {
    const all = [
      v('1', '9:00 AM', 'No-show', { patient: 'Ana' }),
      v('2', '9:00 AM', 'No-show', { patient: 'Ana' }),
    ];
    expect(countNoShows(all, all[0])).toBe(2);
  });
});

describe('canMarkNoShow', () => {
  // 3:00 PM in Manila.
  const now = new Date('2026-11-26T07:00:00Z');
  it('is offered from 15 minutes after the visit starts, and not before', () => {
    expect(canMarkNoShow(v('a', '2:45 PM', 'Booked'), now)).toBe(true);
    expect(canMarkNoShow(v('b', '2:46 PM', 'Booked'), now)).toBe(false);
    expect(canMarkNoShow(v('c', '4:00 PM', 'Booked'), now)).toBe(false);
  });
  it('is always offered for an earlier day, never for a later one', () => {
    expect(canMarkNoShow(v('d', '9:00 PM', 'Booked', { day: '2026-11-25' }), now)).toBe(true);
    expect(canMarkNoShow(v('e', '9:00 AM', 'Booked', { day: '2026-11-27' }), now)).toBe(false);
  });
});

describe('canUndoNoShow', () => {
  it('is offered to the admin on a no-show only', () => {
    expect(canUndoNoShow(v('a', '9:00 AM', 'No-show'), 'admin')).toBe(true);
    expect(canUndoNoShow(v('b', '9:00 AM', 'No-show'), 'staff')).toBe(false);
    expect(canUndoNoShow(v('c', '9:00 AM', 'Booked'), 'admin')).toBe(false);
  });
});

describe('groupVisits with open slots', () => {
  const cancelledOnly = [v('gone', '10:00 AM', 'Cancelled')];

  it('drops the later group when it is empty and there are no open slots', () => {
    expect(groupVisits(cancelledOnly, TODAY, TODAY).map((g) => g.key)).toEqual(['away']);
  });

  it('keeps the later group, empty, when open slots need somewhere to show', () => {
    expect(groupVisits(cancelledOnly, TODAY, TODAY, true).map((g) => g.key)).toEqual([
      'later',
      'away',
    ]);
  });
});

describe('nextStep', () => {
  const on = (status: VisitStatus, day = TODAY) => nextStep({ status, day }, TODAY);
  it('names the desk’s next button for a visit, primary where it is the main job', () => {
    expect(on('Pending')).toEqual({ label: 'Confirm', action: 'confirm', primary: true });
    expect(on('Booked')).toEqual({ label: 'Check in', action: 'checkIn', primary: false });
    expect(on('Exam done')).toEqual({ label: 'Complete', action: 'complete', primary: true });
    for (const status of ['Waiting', 'In exam', 'Completed', 'Cancelled', 'No-show'] as const)
      expect(on(status)).toBeNull();
  });

  it('offers check-in only on the visit’s own day (the server refuses any other day)', () => {
    expect(on('Booked', '2099-01-01')).toBeNull();
    expect(on('Pending', '2099-01-01')).toEqual({
      label: 'Confirm',
      action: 'confirm',
      primary: true,
    });
  });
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
