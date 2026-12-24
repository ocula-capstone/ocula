import {
  PHOTO_MAX_BYTES,
  PHOTO_TYPES,
  signed,
  type CorrectionValues,
  type Readings,
} from '@/api/exams';
import type { AddPair, ExamText, Prescription, Reading, Scan } from '@/types/clinic';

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

// An exam's or a prescription's numbers as the boxes hold them.
export const readingsOf = (s: Pick<Scan, 'od' | 'os' | 'add' | 'pd'>): Readings => ({
  od: s.od,
  os: s.os,
  add: s.add ?? ['', ''],
  pd: s.pd ?? '',
});

// What the Edit window corrects: a final exam or a prescription.
export type Correction =
  { kind: 'exam'; record: Scan } | { kind: 'prescription'; record: Prescription };

const NO_TEXT: ExamText = {
  chiefComplaint: '',
  odVa: '',
  osVa: '',
  diagnosis: '',
  recommendations: '',
};

// The Edit window's boxes as the record was saved.
export function correctionStart({ kind, record }: Correction): CorrectionValues {
  const values = {
    ...readingsOf(record),
    ...NO_TEXT,
    type: 'spectacles' as const,
    expiresOn: '',
    notes: '',
    prescribedById: '',
  };
  if (kind === 'exam') return { ...values, ...record.text };
  return {
    ...values,
    type: record.contactLens ? 'contact_lens' : 'spectacles',
    expiresOn: record.expiresOn ?? '',
    notes: record.notes ?? '',
    prescribedById: record.doctorId ?? '',
  };
}

// Who can be named on a prescription: its own doctor, then the clinic's doctors at its exam's branch
// (any branch for an outside one), as the server checks.
export const prescriberChoices = (
  rx: Pick<Prescription, 'doctorId' | 'doctor' | 'branch'>,
  doctors: { id: string; fullName: string; branches: { code: string }[] }[],
) => [
  ...(rx.doctorId ? [{ id: rx.doctorId, name: rx.doctor ?? '' }] : []),
  ...doctors
    .filter(
      (d) => d.id !== rx.doctorId && (!rx.branch || d.branches.some((b) => b.code === rx.branch)),
    )
    .map((d) => ({ id: d.id, name: d.fullName })),
];

// Where each server field sits in the boxes.
type Slot = { get: (r: Readings) => string; set: (r: Readings, v: string) => void };
const eyeBox = (eye: 'od' | 'os', i: number): Slot => ({
  get: (r) => r[eye][i],
  set: (r, v) => {
    r[eye][i] = v;
  },
});
const addBox = (i: number): Slot => ({
  get: (r) => r.add[i],
  set: (r, v) => {
    r.add[i] = v;
  },
});
const SLOTS: Record<string, Slot> = {
  odSphere: eyeBox('od', 0),
  odCylinder: eyeBox('od', 1),
  odAxis: eyeBox('od', 2),
  osSphere: eyeBox('os', 0),
  osCylinder: eyeBox('os', 1),
  osAxis: eyeBox('os', 2),
  odAdd: addBox(0),
  osAdd: addBox(1),
  pd: {
    get: (r) => r.pd,
    set: (r, v) => {
      r.pd = v;
    },
  },
};
// Cylinder and axis go in together, as the server fills them (one without the other is refused).
const UNITS = [
  ['odSphere'],
  ['odCylinder', 'odAxis'],
  ['osSphere'],
  ['osCylinder', 'osAxis'],
  ['odAdd'],
  ['osAdd'],
  ['pd'],
];

// The boxes once the slip is read: what the server `filled` goes into the boxes still empty here. A
// number typed meanwhile stays (the server never overwrites either), and so does its pair's other box.
export function fillFromSlip(boxes: Readings, exam: Readings, filled: string[]): Readings {
  const next: Readings = {
    od: [...boxes.od] as Reading,
    os: [...boxes.os] as Reading,
    add: [...boxes.add] as AddPair,
    pd: boxes.pd,
  };
  for (const unit of UNITS)
    if (unit.every((k) => filled.includes(k) && SLOTS[k].get(next).trim() === ''))
      for (const k of unit) SLOTS[k].set(next, SLOTS[k].get(exam));
  return next;
}

// The boxes that now hold the slip's number: what the server filled and the box took.
export const slipMarks = (boxes: Readings, exam: Readings, filled: string[]) =>
  filled.filter(
    (k) => SLOTS[k] && SLOTS[k].get(boxes) !== '' && SLOTS[k].get(boxes) === SLOTS[k].get(exam),
  );

// The note under the slip photo: none beside an error (the error says what happened), else how the
// reading went; `landed` is how many boxes took the slip's numbers (null before any reading).
export const slipNote = (s: {
  pending: boolean;
  failed: boolean;
  landed: number | null;
  idleNote: string;
}) =>
  s.pending
    ? 'This takes a few seconds.'
    : s.failed
      ? ''
      : s.landed === 0
        ? 'Nothing new to fill: the boxes the slip shows already have numbers.'
        : s.landed
          ? 'Check the boxes marked "From slip" against the photo.'
          : s.idleNote;
