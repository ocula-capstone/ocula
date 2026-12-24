import { api, ApiError, NETWORK_ERROR } from '@/api/client';
import { formatManilaTime, manilaDayKey } from '@/lib/dates';
import type { AddPair, Exam, Prescription, Reading, Scan } from '@/types/clinic';

// The exams and prescriptions endpoints, and the one place a server exam becomes the Scan the
// Auto-refractor draws (and a server prescription the Prescription the patient record draws), plus
// the patient's own (GET /me/exams, /me/prescriptions).

type Eye = 'od' | 'os';
type Numbers = Record<`${Eye}${'Sphere' | 'Cylinder' | 'Axis' | 'Add'}` | 'pd', number | null>;

export interface ApiExam extends Numbers {
  id: string;
  status: 'draft' | 'final';
  examinedAt: string;
  appointmentId: string | null;
  patient: { id: string; code: string; fullName: string };
  branch: { id: string; code: string; name: string };
  optometrist: { id: string; fullName: string };
  ocrImagePath: string | null;
}

// Everything typed for an exam or a prescription, as the boxes hold it: each eye's sphere, cylinder
// and axis, each eye's reading add, and the PD.
export interface Readings {
  od: Reading;
  os: Reading;
  add: AddPair;
  pd: string;
}

// A power as written on a prescription: "+1.25", "-0.50", "0.00" (the exam rules use it too).
export const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(2)}`;
// A power, an axis as a whole number and a PD in mm; empty when not measured.
const power = (n: number | null) => (n === null ? '' : signed(n));
const plain = (n: number | null) => (n === null ? '' : String(n));
const reading = (e: Numbers, eye: Eye): Reading => [
  power(e[`${eye}Sphere`]),
  power(e[`${eye}Cylinder`]),
  plain(e[`${eye}Axis`]),
];

export const toScan = (e: ApiExam): Scan => ({
  id: e.id,
  ...(e.appointmentId && { visitId: e.appointmentId }),
  patient: e.patient.fullName,
  branch: e.branch.code,
  day: manilaDayKey(e.examinedAt),
  time: formatManilaTime(e.examinedAt),
  od: reading(e, 'od'),
  os: reading(e, 'os'),
  add: [power(e.odAdd), power(e.osAdd)],
  pd: plain(e.pd),
  status: e.status === 'final' ? 'Exam done' : 'Needs review',
  doctorId: e.optometrist.id,
  doctor: e.optometrist.fullName,
  hasPhoto: e.ocrImagePath !== null,
});

export interface ApiPrescription extends Numbers {
  id: string;
  type: 'spectacles' | 'contact_lens';
  examId: string | null;
  prescribedBy: { id: string; fullName: string } | null;
  notes: string | null;
  issuedAt: string;
  expiresAt: string | null;
  isExpired: boolean;
}

// The patient's own copy (GET /me/prescriptions) names the doctor only.
type ApiMyPrescription = Omit<ApiPrescription, 'prescribedBy'> & { prescribedBy: string | null };

// Any prescription, once its doctor is just a name.
const toPrescription = (p: ApiMyPrescription): Prescription => ({
  id: p.id,
  day: manilaDayKey(p.issuedAt),
  expiresOn: p.expiresAt,
  isExpired: p.isExpired,
  outside: p.examId === null,
  contactLens: p.type === 'contact_lens',
  doctor: p.prescribedBy,
  od: reading(p, 'od'),
  os: reading(p, 'os'),
  add: [power(p.odAdd), power(p.osAdd)],
  pd: plain(p.pd),
  notes: p.notes,
});

// A prescription in a patient's history (GET /patients/:id/history), which sends the doctor whole.
export const toHistoryPrescription = (p: ApiPrescription): Prescription =>
  toPrescription({ ...p, prescribedBy: p.prescribedBy?.fullName ?? null });

// The signed-in patient's prescriptions, newest first; the server works out isExpired.
export const listMyPrescriptions = () =>
  api<ApiMyPrescription[]>('/me/prescriptions').then((rows) => rows.map(toPrescription));

// The patient's own final exams as the server sends them: the result, no staff or OCR fields.
interface ApiMyExam extends Numbers {
  id: string;
  examinedAt: string;
  branch: { code: string; name: string };
  optometrist: string;
  diagnosis: string | null;
  recommendations: string | null;
}

const toMyExam = (e: ApiMyExam): Exam => ({
  id: e.id,
  day: manilaDayKey(e.examinedAt),
  doctor: e.optometrist,
  branch: e.branch.code,
  diagnosis: e.diagnosis,
  recommendations: e.recommendations,
  od: reading(e, 'od'),
  os: reading(e, 'os'),
  add: [power(e.odAdd), power(e.osAdd)],
  pd: plain(e.pd),
});

// The signed-in patient's final exams, newest first.
export const listMyExams = () => api<ApiMyExam[]>('/me/exams').then((rows) => rows.map(toMyExam));

// A typed box back to the number the server wants; an empty box is "not measured". The server
// checks the ranges and steps (sphere ±30 in 0.25 steps, cylinder −10 to 0, axis 1–180 with a
// cylinder, add +0.75 to +4.00, PD 50 to 75 mm). Text that is not a number ("1.25x") goes as typed,
// so the server refuses it under its box instead of it being saved as not measured.
const num = (s: string): number | string | null => {
  if (s.trim() === '') return null;
  const n = Number(s.replace(/^\+/, ''));
  return Number.isNaN(n) ? s : n;
};
const toNumbers = ({
  od,
  os,
  add,
  pd,
}: Readings): Record<keyof Numbers, number | string | null> => ({
  odSphere: num(od[0]),
  odCylinder: num(od[1]),
  odAxis: num(od[2]),
  odAdd: num(add[0]),
  osSphere: num(os[0]),
  osCylinder: num(os[1]),
  osAxis: num(os[2]),
  osAdd: num(add[1]),
  pd: num(pd),
});

// The exams at a branch (every branch without one), either on one Manila day or still under review
// (drafts, whatever their day). shortcut: one page of 100 is a day's exams, or the open drafts, at
// one branch; page through it if a branch ever has more.
export const listExams = (
  branchId: string | undefined,
  filter: { day: string } | { status: 'draft' },
) =>
  api<{ items: ApiExam[] }>(
    `/exams?${new URLSearchParams({
      pageSize: '100',
      ...('day' in filter ? { from: filter.day, to: filter.day } : filter),
      ...(branchId && { branchId }),
    })}`,
  ).then((res) => res.items.map(toScan));

// How many final exams one optometrist did between two Manila days (the server's total).
export const countFinalExams = (optometristId: string, from: string, to: string) =>
  api<{ total: number }>(
    `/exams?${new URLSearchParams({ optometristId, status: 'final', from, to, pageSize: '1' })}`,
  ).then((res) => res.total);

interface NewExam {
  patientId: string;
  branchId: string;
  appointmentId: string;
  optometristId: string;
}

// Starts the visit's exam: an empty draft, and the server moves the visit to In exam at once; the
// readings come after (saveExamReadings, or the slip photo). When it already has one (two people
// pressed Start exam at once, or a screen not yet refreshed), that visit's draft comes back instead
// of the refusal (409 appointment_has_exam); 409 invalid_status otherwise.
export async function startExam(input: NewExam) {
  try {
    return toScan(await api<ApiExam>('/exams', { method: 'POST', body: input }));
  } catch (e) {
    if (!(e instanceof ApiError) || e.code !== 'appointment_has_exam') throw e;
    const drafts = await api<{ items: ApiExam[] }>(
      `/exams?${new URLSearchParams({ patientId: input.patientId, status: 'draft', pageSize: '100' })}`,
    );
    const draft = drafts.items.find((x) => x.appointmentId === input.appointmentId);
    if (!draft) throw e;
    return toScan(draft);
  }
}

// A draft exam's numbers as the boxes hold them (an empty box clears one). The first reading moves
// the visit to In exam. 409 exam_final; 422 for a number out of range, under its box.
export const saveExamReadings = (examId: string, readings: Readings) =>
  api<ApiExam>(`/exams/${examId}`, { method: 'PATCH', body: toNumbers(readings) }).then(toScan);

// Only what changed is sent: the server logs each correction with its before and after.
const changed = (before: Record<string, unknown>, after: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(after).filter(([k, v]) => v !== before[k]));

// Corrects a final exam (optometrists at its branch, the admin). It stays final, and prescriptions
// already issued keep their own numbers. 403 branch_forbidden; 422 for a number, under its box.
export const correctExam = (examId: string, before: Readings, after: Readings) =>
  api<unknown>(`/exams/${examId}`, {
    method: 'PATCH',
    body: changed(toNumbers(before), toNumbers(after)),
  });

// A prescription's glasses or contact lenses and its expiry (empty: none), as the window holds them.
export interface RxTerms {
  type: ApiPrescription['type'];
  expiresOn: string;
}
const rxBody = ({ type, expiresOn, ...readings }: Readings & RxTerms) => ({
  ...toNumbers(readings),
  type,
  expiresAt: expiresOn || null,
});

// Corrects a prescription (optometrists, the admin); its exam is not changed. 403 branch_forbidden
// (an exam from a branch the doctor does not work at); 422 under the box.
export const correctPrescription = (
  id: string,
  before: Readings & RxTerms,
  after: Readings & RxTerms,
) =>
  api<unknown>(`/prescriptions/${id}`, {
    method: 'PATCH',
    body: changed(rxBody(before), rxBody(after)),
  });

// A draft exam started by mistake, gone with its slip photo (staff and optometrists). The visit
// keeps its status. 409 exam_final once it is final.
export const deleteDraftExam = (examId: string) =>
  api<void>(`/exams/${examId}`, { method: 'DELETE' });

// The final prescription for an exam, with the numbers the doctor settled on. It finalizes the
// exam, and the server moves the visit to Exam done.
export const saveFinalPrescription = (examId: string, readings: Readings, prescribedById: string) =>
  api<unknown>('/prescriptions', {
    method: 'POST',
    body: { examId, prescribedById, ...toNumbers(readings) },
  });

// A prescription the patient brought from another clinic (no exam here). 422 for a number out of
// range or an expiry already past.
export const addOutsidePrescription = (
  input: RxTerms & { patientId: string; readings: Readings },
) =>
  api<unknown>('/prescriptions', {
    method: 'POST',
    body: {
      patientId: input.patientId,
      type: input.type,
      ...(input.expiresOn && { expiresAt: input.expiresOn }),
      ...toNumbers(input.readings),
    },
  });

// The slip photos the server keeps: JPEG, PNG or WebP, at most 10 MB.
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

// Attaches the machine slip's photo to a draft exam in three steps: the server gives an upload
// link, the photo goes straight to file storage, then the server attaches it (and moves the visit
// to In exam). Read the slip (readSlip) then fills the exam from it.
export async function attachSlipPhoto(examId: string, photo: File) {
  const link = await api<{ path: string; uploadUrl: string; contentType: string }>(
    `/exams/${examId}/image/upload-url`,
    { method: 'POST', body: { contentType: photo.type } },
  );
  // File storage is not our server, so this one call skips the API client.
  const res = await fetch(link.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': link.contentType },
    body: photo,
  }).catch(() => {
    throw new ApiError(0, 'network_error', NETWORK_ERROR);
  });
  if (!res.ok)
    throw new ApiError(res.status, 'upload_failed', 'The photo could not be uploaded. Try again.');
  await api(`/exams/${examId}/image`, { method: 'PUT', body: { path: link.path } });
}

// Reads the slip photo of a draft exam: the server fills only its empty boxes (never one already
// typed) and returns the exam with the boxes it filled (odSphere, pd, …). Usually 1–5 s, up to ~30 s
// when Google is busy. 409 exam_final; 422 no_image, ocr_failed; 503 ocr_busy, ocr_unavailable;
// 502 ocr_error.
export const readSlip = (examId: string) =>
  api<ApiExam & { ocrRaw: { filled?: string[] } | null }>(`/exams/${examId}/ocr`, {
    method: 'POST',
  }).then((e) => ({ scan: toScan(e), filled: e.ocrRaw?.filled ?? [] }));

// A link to view the slip photo, valid for 5 minutes.
export const slipPhotoUrl = (examId: string) =>
  api<{ url: string }>(`/exams/${examId}/image`).then((res) => res.url);
