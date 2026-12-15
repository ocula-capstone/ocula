import { api } from '@/api/client';
import type { Branch } from '@/types/branch';

// GET /branches: every clinic branch, sorted by name.
export const listBranches = () => api<Branch[]>('/branches');

// What the admin may change on a branch. An empty address or phone is sent as null (cleared).
export type BranchChanges = Pick<
  Branch,
  'name' | 'address' | 'phone' | 'onlineBookingEnabled' | 'closingTime'
>;

// PATCH /branches/:id (admin): the branch as saved. 422 under the field for a bad value.
export const updateBranch = (id: string, changes: BranchChanges) =>
  api<Branch>(`/branches/${id}`, { method: 'PATCH', body: changes });
