import { api } from '@/api/client';

// The clinic's doctors as the public site lists them (GET /catalog/optometrists, no sign-in):
// names and branches only.
interface PublicDoctor {
  id: string;
  fullName: string;
  branches: { id: string; code: string; name: string }[];
}

export const listDoctors = () => api<PublicDoctor[]>('/catalog/optometrists');

// /register/company: up to 5 companies whose name has the text (3+ letters), names starting with it
// first. No sign-in; 429 too_many_attempts after many searches from one network.
export const searchCompanies = (search: string) =>
  api<{ id: string; name: string }[]>(`/catalog/companies?${new URLSearchParams({ search })}`);
