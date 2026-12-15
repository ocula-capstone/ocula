import { api } from '@/api/client';

// The clinic's doctors as the public site lists them (GET /catalog/optometrists, no sign-in):
// names and branches only.
export interface PublicDoctor {
  id: string;
  fullName: string;
  branches: { id: string; code: string; name: string }[];
}

export const listDoctors = () => api<PublicDoctor[]>('/catalog/optometrists');
