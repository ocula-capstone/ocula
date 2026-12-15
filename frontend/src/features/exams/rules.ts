import { PHOTO_MAX_BYTES, PHOTO_TYPES, type Readings } from '@/api/exams';
import type { AddPair, Reading, Scan } from '@/types/clinic';

// The prescription-writing rules, as pure functions: no state, no I/O.

// A typed power as a number: "+1.25", "-0.50", "Plano" or "PL" (0); empty or "DS" (no cylinder) is
// not measured (null). Anything else stays as typed, so the server can say what is wrong with it.
const POWER = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;
function power(s: string): number | null | string {
  const t = s.trim().toLowerCase();
  if (t === '' || t === 'ds') return null;
  if (t === 'plano' || t === 'pl') return 0;
  return POWER.test(t) ? Number(t) : s;
}
const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}`;

// The biggest grade each power box can hold (the server's ranges).
export const MAX_POWER = { sphere: 30, cylinder: 10, add: 4 } as const;

// A power box tidied once typing is done: "1" → "+1.00", "-1" → "-1.00", "0" → "0.00", ".5" →
// "+0.50". Staff often leave out the dot: a whole number bigger than any real grade for the box
// (`max`) is read in hundredths, so "-350" → "-3.50" and a cylinder's "-25" → "-0.25". Words
// (Plano, DS) and anything unreadable stay as typed.
export function formatPower(s: string, max: number): string {
  const t = s.trim();
  if (!POWER.test(t)) return s;
  const n = Number(t);
  return signed(!t.includes('.') && Math.abs(n) > max ? n / 100 : n);
}

// One eye in the minus-cylinder form the server stores. A plus cylinder is the same lens written
// the other way: sphere + cylinder, the cylinder's sign flipped, the axis turned 90°. "090" becomes
// 90.
function minusCylinder([sph, cyl, axis]: Reading): Reading {
  const s = power(sph);
  const c = power(cyl);
  const a = /^\d+$/.test(axis.trim()) ? Number(axis.trim()) : null;
  const text = (v: number | null | string) =>
    v === null ? '' : typeof v === 'number' ? signed(v) : v;
  if (typeof c === 'number' && c > 0 && typeof s !== 'string' && a !== null) {
    return [signed((s ?? 0) + c), signed(-c), String(a > 90 ? a - 90 : a + 90)];
  }
  return [text(s), text(c), a === null ? axis.trim() : String(a)];
}

// Everything typed, ready to send: both eyes in minus-cylinder form, Plano and DS written as
// numbers.
export const toSaved = (r: Readings): Readings => ({
  ...r,
  od: minusCylinder(r.od),
  os: minusCylinder(r.os),
  add: [r.add[0], r.add[1]].map((x) => {
    const v = power(x);
    return typeof v === 'number' ? signed(v) : (v ?? '');
  }) as Readings['add'],
});

// A plus cylinder was typed, so the form can say it will be saved in minus form.
export const hasPlusCylinder = (r: Readings) =>
  [r.od[1], r.os[1]].some((c) => {
    const v = power(c);
    return typeof v === 'number' && v > 0;
  });

// Why a slip photo cannot be saved (the server takes JPEG, PNG or WebP up to 10 MB), or null.
export const photoProblem = (file: File): string | null =>
  PHOTO_TYPES.includes(file.type) && file.size <= PHOTO_MAX_BYTES
    ? null
    : 'Use a JPEG, PNG or WebP photo of at most 10 MB.';

// An exam's numbers as the boxes hold them.
export const readingsOf = (s: Scan): Readings => ({
  od: s.od,
  os: s.os,
  add: s.add ?? ['', ''],
  pd: s.pd ?? '',
});

// Where each server field sits in the boxes.
const SLOT: Record<string, (r: Readings) => [string[], number]> = {
  odSphere: (r) => [r.od, 0],
  odCylinder: (r) => [r.od, 1],
  odAxis: (r) => [r.od, 2],
  osSphere: (r) => [r.os, 0],
  osCylinder: (r) => [r.os, 1],
  osAxis: (r) => [r.os, 2],
  odAdd: (r) => [r.add, 0],
  osAdd: (r) => [r.add, 1],
};

// The boxes once the slip is read: each box the server `filled` takes the exam's new number, unless
// something was typed in it here meanwhile (that stays, as the server never overwrites either).
export function fillFromSlip(boxes: Readings, exam: Readings, filled: string[]): Readings {
  const next: Readings = {
    od: [...boxes.od] as Reading,
    os: [...boxes.os] as Reading,
    add: [...boxes.add] as AddPair,
    pd: boxes.pd,
  };
  for (const key of filled) {
    if (key === 'pd') {
      if (next.pd.trim() === '') next.pd = exam.pd;
      continue;
    }
    const slot = SLOT[key];
    if (!slot) continue;
    const [box, i] = slot(next);
    if (box[i].trim() === '') box[i] = slot(exam)[0][i];
  }
  return next;
}
