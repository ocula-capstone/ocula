import { api } from '@/api/client';
import type { Company } from '@/types/clinic';

// The company list (field work). Anyone at the clinic lists and adds; only the admin renames,
// merges and removes. Errors: 409 company_exists (the name is taken, case and punctuation aside),
// 409 company_in_use (has patients or field visits: merge it instead).

// shortcut: one page of 100 companies, A–Z; page through it if the clinic ever has more.
export const listCompanies = (search: string) =>
  api<{ items: Company[] }>(
    `/companies?${new URLSearchParams({ pageSize: '100', ...(search && { search }) })}`,
  ).then((res) => res.items);

export const createCompany = (name: string) =>
  api<Company>('/companies', { method: 'POST', body: { name } });

export const renameCompany = (id: string, name: string) =>
  api<Company>(`/companies/${id}`, { method: 'PATCH', body: { name } });

// Its patients and field visits move to `intoId`, and it is deleted. Returns the kept company.
export const mergeCompany = (id: string, intoId: string) =>
  api<Company>(`/companies/${id}/merge`, { method: 'POST', body: { intoId } });

export const removeCompany = (id: string) => api<void>(`/companies/${id}`, { method: 'DELETE' });

// /register/company: up to 5 companies whose name has the text (3+ letters), names starting with it
// first. No sign-in; 429 too_many_attempts after many searches from one network.
export const searchCompanies = (search: string) =>
  api<{ id: string; name: string }[]>(`/catalog/companies?${new URLSearchParams({ search })}`);
