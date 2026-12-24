import { type ApiAppointment, toAppointment } from '@/api/appointments';
import { api } from '@/api/client';
import { type ApiExam, type ApiPrescription, toHistoryPrescription, toScan } from '@/api/exams';
import { type ApiOrder, toOrder } from '@/api/orders';
import { type ApiRecall, toRecall } from '@/api/recalls';
import { manilaDayKey } from '@/lib/dates';
import type { PatientProfile, PatientSummary } from '@/types/clinic';

// GET /patients: the patient list, searched, filtered, sorted and paged by the server. GET
// /patients/:id/history: one patient's whole file. Staff also edit a file and manage its login;
// a patient edits a few details of their own (/me/patient).

export type LastVisitWithin = 'today' | '7d' | '30d';
export type PatientSort = 'name' | 'recent' | 'balance' | 'next_recall';
export type PatientStatus = 'has_balance' | 'overdue_recall' | 'due_today';

export interface PatientQuery {
  search?: string;
  // Any of these home branches; files with no home branch are left out.
  homeBranchId?: string[];
  lastVisit?: LastVisitWithin;
  // Any of these (the server matches a patient that fits at least one).
  status?: PatientStatus[];
  sort?: PatientSort;
  // true: has an app login; false: the file only.
  hasAccount?: boolean;
  // Only this company's patients (field work).
  companyId?: string;
  // true: company patients; false: walk-ins (no company).
  hasCompany?: boolean;
  // From 1.
  page: number;
  // At most 100.
  pageSize: number;
}

interface PatientPage {
  items: PatientSummary[];
  total: number;
}

// One patient as the API sends it (only the fields the list uses).
interface ApiPatient {
  id: string;
  code: string;
  fullName: string;
  phone: string | null;
  homeBranch: { id: string; code: string; name: string } | null;
  // ISO timestamp of the last visit they checked in for.
  lastVisit: string | null;
  visitCount: number;
  balance: number;
  nextRecall: string | null;
  company: { id: string; name: string } | null;
}

const toPatientSummary = (p: ApiPatient): PatientSummary => ({
  id: p.id,
  code: p.code,
  name: p.fullName,
  phone: p.phone,
  lastVisit: p.lastVisit ? manilaDayKey(p.lastVisit) : null,
  nextRecall: p.nextRecall,
  branch: p.homeBranch?.name ?? null,
  company: p.company?.name ?? null,
  balance: p.balance,
  visits: p.visitCount,
});

export async function listPatients(query: PatientQuery): Promise<PatientPage> {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.search) params.set('search', query.search);
  if (query.homeBranchId?.length) params.set('homeBranchId', query.homeBranchId.join(','));
  if (query.lastVisit) params.set('lastVisit', query.lastVisit);
  if (query.status?.length) params.set('status', query.status.join(','));
  if (query.sort) params.set('sort', query.sort);
  if (query.hasAccount !== undefined) params.set('hasAccount', String(query.hasAccount));
  if (query.companyId) params.set('companyId', query.companyId);
  if (query.hasCompany !== undefined) params.set('hasCompany', String(query.hasCompany));
  const page = await api<{ items: ApiPatient[]; total: number }>(`/patients?${params}`);
  return { items: page.items.map(toPatientSummary), total: page.total };
}

interface ApiPatientDetails {
  id: string;
  code: string;
  fullName: string;
  phone: string | null;
  birthDate: string | null;
  sex: 'male' | 'female' | null;
  address: string | null;
  occupation: string | null;
  companyName: string | null;
  notes: string | null;
  homeBranch: { name: string } | null;
  account: { email: string | null; phone: string | null; isActive: boolean } | null;
}

interface ApiHistory {
  patient: ApiPatientDetails;
  summary: {
    visitCount: number;
    lastVisit: string | null;
    balance: number | null;
    nextRecall: string | null;
    currentPrescriptionId: string | null;
  };
  visits: ApiAppointment[];
  exams: ApiExam[];
  prescriptions: ApiPrescription[];
  orders: ApiOrder[] | null;
  recalls: ApiRecall[];
}

export async function getPatientHistory(id: string): Promise<PatientProfile> {
  const h = await api<ApiHistory>(`/patients/${id}/history`);
  const p = h.patient;
  return {
    patient: {
      id: p.id,
      code: p.code,
      name: p.fullName,
      phone: p.phone,
      birthDate: p.birthDate,
      sex: p.sex && (p.sex === 'male' ? 'Male' : 'Female'),
      address: p.address,
      occupation: p.occupation,
      company: p.companyName,
      notes: p.notes,
      branch: p.homeBranch?.name ?? null,
      account: p.account,
    },
    summary: {
      visits: h.summary.visitCount,
      lastVisit: h.summary.lastVisit && manilaDayKey(h.summary.lastVisit),
      nextRecall: h.summary.nextRecall,
      balance: h.summary.balance,
      currentPrescriptionId: h.summary.currentPrescriptionId,
    },
    visits: h.visits.map(toAppointment),
    exams: h.exams.map(toScan),
    prescriptions: h.prescriptions.map((p) => ({
      ...toHistoryPrescription(p),
      branch: h.exams.find((e) => e.id === p.examId)?.branch.code,
    })),
    orders: h.orders && h.orders.map(toOrder),
    recalls: h.recalls.map(toRecall),
  };
}

// What staff change on a file. null clears a field; the server checks each one (422 with a message
// per field).
interface PatientChanges {
  fullName: string;
  phone: string | null;
  birthDate: string | null;
  sex: 'male' | 'female' | null;
  address: string | null;
  occupation: string | null;
  companyName: string | null;
  notes: string | null;
}

export const updatePatient = (id: string, changes: PatientChanges) =>
  api<unknown>(`/patients/${id}`, { method: 'PATCH', body: changes });

// Opens a new file (staff), at `homeBranchId`; returns its id.
export const createPatient = (file: PatientChanges & { homeBranchId: string | null }) =>
  api<{ id: string }>('/patients', { method: 'POST', body: file }).then((p) => p.id);

// A login for a file without one: the phone (the file's own number when left out) and an optional
// email. 409 already_has_account, phone_taken or email_taken.
export const givePortalAccess = (id: string, login: { phone?: string; email?: string }) =>
  api<{ temporaryPassword: string }>(`/patients/${id}/portal-access`, {
    method: 'POST',
    body: login,
  }).then((res) => res.temporaryPassword);

// A new one-time password; the patient is signed out everywhere. 409 no_account.
export const resetPatientPassword = (id: string) =>
  api<{ temporaryPassword: string }>(`/patients/${id}/reset-password`, { method: 'POST' }).then(
    (res) => res.temporaryPassword,
  );

// What a patient changes on their own file (GET and PATCH /me/patient); null clears a field. The
// server takes no email or phone here: those stay with the clinic admin.
export interface MyDetails {
  address: string | null;
  occupation: string | null;
}

// The signed-in patient's own file (GET /me/patient, and PATCH's answer): their patient number
// ("P-000123") and the details they may change.
interface MyPatient extends MyDetails {
  code: string;
}

export const getMyPatient = () => api<MyPatient>('/me/patient');

export const updateMyDetails = (changes: MyDetails) =>
  api<MyPatient>('/me/patient', { method: 'PATCH', body: changes });
