import { type ApiAppointment, toAppointment } from '@/api/appointments';
import { api } from '@/api/client';
import { type ApiExam, type ApiPrescription, toPrescription, toScan } from '@/api/exams';
import { type ApiOrder, toOrder } from '@/api/orders';
import { type ApiRecall, toRecall } from '@/api/recalls';
import { manilaDayKey } from '@/lib/dates';
import type { PatientProfile, PatientSummary } from '@/types/clinic';

// GET /patients: the patient list, searched, filtered, sorted and paged by the server. GET
// /patients/:id/history: one patient's whole file.

export type LastVisitWithin = 'today' | '7d' | '30d';
export type PatientSort = 'name' | 'recent' | 'balance' | 'next_recall';
export type PatientStatus = 'has_balance' | 'overdue_recall' | 'due_today';

export interface PatientQuery {
  search?: string;
  homeBranchId?: string;
  lastVisit?: LastVisitWithin;
  // Any of these (the server matches a patient that fits at least one).
  status?: PatientStatus[];
  sort?: PatientSort;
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
}

const toPatientSummary = (p: ApiPatient): PatientSummary => ({
  id: p.id,
  code: p.code,
  name: p.fullName,
  phone: p.phone,
  lastVisit: p.lastVisit ? manilaDayKey(p.lastVisit) : null,
  nextRecall: p.nextRecall,
  branch: p.homeBranch?.name ?? null,
  balance: p.balance,
  visits: p.visitCount,
});

export async function listPatients(query: PatientQuery): Promise<PatientPage> {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.search) params.set('search', query.search);
  if (query.homeBranchId) params.set('homeBranchId', query.homeBranchId);
  if (query.lastVisit) params.set('lastVisit', query.lastVisit);
  if (query.status?.length) params.set('status', query.status.join(','));
  if (query.sort) params.set('sort', query.sort);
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
    prescriptions: h.prescriptions.map(toPrescription),
    orders: h.orders && h.orders.map(toOrder),
    recalls: h.recalls.map(toRecall),
  };
}
