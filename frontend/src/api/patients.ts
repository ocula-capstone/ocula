import { api } from '@/api/client';
import { manilaDayKey } from '@/lib/dates';
import { formatPhone } from '@/lib/phone';
import type { PatientSummary } from '@/types/clinic';

// GET /patients: the patient list, searched, filtered, sorted and paged by the server.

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

export interface PatientPage {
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

// "MRB Optical Clinic Pasay" -> "Pasay".
const place = (branchName: string) => /(\S+)$/.exec(branchName)?.[1] ?? branchName;

export const toPatientSummary = (p: ApiPatient): PatientSummary => ({
  id: p.id,
  code: p.code,
  name: p.fullName,
  phone: p.phone ? formatPhone(p.phone) : null,
  lastVisit: p.lastVisit ? manilaDayKey(p.lastVisit) : null,
  nextRecall: p.nextRecall,
  branch: p.homeBranch ? place(p.homeBranch.name) : null,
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
