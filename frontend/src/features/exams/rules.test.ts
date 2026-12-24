import { describe, expect, it } from 'vitest';
import type { Readings } from '@/api/exams';
import type { Prescription, Scan } from '@/types/clinic';
import {
  correctionStart,
  fillFromSlip,
  prescriberChoices,
  formatPower,
  hasPlusCylinder,
  MAX_POWER,
  photoProblem,
  slipMarks,
  slipNote,
  toSaved,
} from '@/features/exams/rules';

const rx = (over: Partial<Readings>): Readings => ({
  od: ['', '', ''],
  os: ['', '', ''],
  add: ['', ''],
  pd: '',
  ...over,
});

describe('toSaved', () => {
  it('writes a plus cylinder in minus form: the same lens', () => {
    const out = toSaved(rx({ od: ['+2.00', '+2.00', '175'], os: ['-1.25', '+3.00', '45'] }));
    expect(out.od).toEqual(['+4.00', '-2.00', '85']);
    expect(out.os).toEqual(['+1.75', '-3.00', '135']);
  });

  it('keeps a minus cylinder, and reads Plano, DS and a padded axis', () => {
    expect(toSaved(rx({ od: ['-2.00', '-0.75', '090'] })).od).toEqual(['-2.00', '-0.75', '90']);
    expect(toSaved(rx({ od: ['Plano', 'DS', ''] })).od).toEqual(['0.00', '', '']);
    expect(toSaved(rx({ od: ['PL', '+1.00', '180'] })).od).toEqual(['+1.00', '-1.00', '90']);
  });

  it('leaves what it cannot read as typed, for the server to explain', () => {
    expect(toSaved(rx({ od: ['abc', '+1.00', '90'] })).od).toEqual(['abc', '+1.00', '90']);
  });
});

describe('hasPlusCylinder', () => {
  it('spots a plus cylinder in either eye', () => {
    expect(hasPlusCylinder(rx({ os: ['-1.00', '+0.50', '90'] }))).toBe(true);
    expect(hasPlusCylinder(rx({ od: ['-1.00', '-0.50', '90'] }))).toBe(false);
  });
});

describe('formatPower', () => {
  const sphere = (t: string) => formatPower(t, MAX_POWER.sphere);
  it('writes a typed power with its sign and two decimals', () => {
    expect(['1', '-1', '0', '.5', '-1.2', '+2', ' 3 '].map(sphere)).toEqual([
      '+1.00',
      '-1.00',
      '0.00',
      '+0.50',
      '-1.20',
      '+2.00',
      '+3.00',
    ]);
  });

  it('reads a whole number past any real grade as hundredths: -350 is -3.50', () => {
    expect(['-350', '-550', '125', '-1000', '-25', '3.5'].map(sphere)).toEqual([
      '-3.50',
      '-5.50',
      '+1.25',
      '-10.00',
      '-25.00',
      '+3.50',
    ]);
    // A cylinder tops out at 10 and an add at 4, so smaller numbers are hundredths there.
    expect(formatPower('-25', MAX_POWER.cylinder)).toBe('-0.25');
    expect(formatPower('-10', MAX_POWER.cylinder)).toBe('-10.00');
    expect(formatPower('75', MAX_POWER.add)).toBe('+0.75');
    expect(formatPower('2', MAX_POWER.add)).toBe('+2.00');
  });

  it('leaves words, blanks and anything unreadable as typed', () => {
    expect(['Plano', 'DS', '', 'abc'].map(sphere)).toEqual(['Plano', 'DS', '', 'abc']);
  });
});

describe('photoProblem', () => {
  it('takes a JPEG, PNG or WebP up to 10 MB, nothing else', () => {
    expect(photoProblem(new File(['x'], 'a.jpg', { type: 'image/jpeg' }))).toBeNull();
    expect(photoProblem(new File(['x'], 'a.gif', { type: 'image/gif' }))).toMatch(/JPEG, PNG/);
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'b.png', { type: 'image/png' });
    expect(photoProblem(big)).toMatch(/10 MB/);
  });
});

describe('reading the slip', () => {
  const empty: Readings = { od: ['', '', ''], os: ['', '', ''], add: ['', ''], pd: '' };
  const exam: Readings = {
    od: ['-1.25', '-0.50', '180'],
    os: ['-1.00', '', ''],
    add: ['', ''],
    pd: '62',
  };
  const filled = ['odSphere', 'odCylinder', 'odAxis', 'osSphere', 'pd'];

  it('fills the empty boxes and marks them', () => {
    const boxes = fillFromSlip(empty, exam, filled);
    expect(boxes.od).toEqual(['-1.25', '-0.50', '180']);
    expect(boxes.pd).toBe('62');
    expect(slipMarks(boxes, exam, filled)).toEqual(filled);
  });

  it('keeps a number typed meanwhile, and its cylinder/axis pair stays as typed', () => {
    const typed: Readings = { ...empty, od: ['', '', '90'], pd: '64' };
    const boxes = fillFromSlip(typed, exam, filled);
    // The axis was typed, so the slip's cylinder does not go in beside it.
    expect(boxes.od).toEqual(['-1.25', '', '90']);
    expect(boxes.pd).toBe('64');
    expect(slipMarks(boxes, exam, filled)).toEqual(['odSphere', 'osSphere']);
  });

  it('marks nothing when every box the slip filled was already typed', () => {
    const typed: Readings = {
      od: ['-2.00', '-1.00', '90'],
      os: ['-3.00', '', ''],
      add: ['', ''],
      pd: '64',
    };
    expect(slipMarks(fillFromSlip(typed, exam, filled), exam, filled)).toEqual([]);
  });
});

describe('slipNote', () => {
  const note = (over: Partial<Parameters<typeof slipNote>[0]>) =>
    slipNote({ pending: false, failed: false, landed: null, idleNote: 'Idle', ...over });

  it('says how the reading went, and nothing beside an error', () => {
    expect(note({})).toBe('Idle');
    expect(note({ pending: true })).toBe('This takes a few seconds.');
    expect(note({ failed: true, landed: 2 })).toBe('');
    expect(note({ landed: 0 })).toMatch(/^Nothing new to fill/);
    expect(note({ landed: 3 })).toBe('Check the boxes marked "From slip" against the photo.');
  });
});

describe('correctionStart', () => {
  const numbers: Readings = {
    od: ['-1.25', '-0.50', '90'],
    os: ['-1.00', '', ''],
    add: ['', ''],
    pd: '62',
  };

  it("starts a prescription's window from its numbers, lens kind and expiry", () => {
    const record: Prescription = {
      id: 'rx1',
      day: '2026-11-26',
      expiresOn: '2027-11-26',
      isExpired: false,
      outside: false,
      contactLens: true,
      doctor: 'Dr. Jun Bueza',
      notes: null,
      ...numbers,
    };
    expect(
      correctionStart({ kind: 'prescription', record: { ...record, doctorId: 'd1' } }),
    ).toMatchObject({
      ...numbers,
      type: 'contact_lens',
      expiresOn: '2027-11-26',
      notes: '',
      prescribedById: 'd1',
    });
  });

  it('names its doctor first, then the doctors at its exam’s branch (any branch when outside)', () => {
    const doctors = [
      { id: 'd1', fullName: 'Dr. Jun', branches: [{ code: 'PASAY' }, { code: 'TAGUIG' }] },
      { id: 'd2', fullName: 'Dr. Daisie', branches: [{ code: 'TAGUIG' }] },
    ];
    const rx = { doctorId: 'd0', doctor: 'Dr. Gone', branch: 'PASAY' };
    expect(prescriberChoices(rx, doctors)).toEqual([
      { id: 'd0', name: 'Dr. Gone' },
      { id: 'd1', name: 'Dr. Jun' },
    ]);
    expect(prescriberChoices({ doctorId: 'd2', doctor: 'Dr. Daisie' }, doctors)).toEqual([
      { id: 'd2', name: 'Dr. Daisie' },
      { id: 'd1', name: 'Dr. Jun' },
    ]);
  });

  it("starts an exam's window from its readings, an empty add when none was measured", () => {
    const record: Scan = {
      id: 'e1',
      patient: 'Ana Reyes',
      branch: 'PASAY',
      time: '9:00 AM',
      status: 'Exam done',
      od: numbers.od,
      os: numbers.os,
    };
    expect(correctionStart({ kind: 'exam', record })).toMatchObject({
      od: numbers.od,
      os: numbers.os,
      add: ['', ''],
      pd: '',
    });
  });
});
