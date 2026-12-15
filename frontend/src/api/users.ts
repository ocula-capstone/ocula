import { api } from '@/api/client';
import type { StaffAccount } from '@/types/auth';

// The clinic's accounts (admin only): the list, a new staff member or optometrist, changes to
// one (details, branches, disable or enable) and a new one-time password. The server's shape is
// used as is. Errors: 409 email_taken / phone_taken; 403 admin_protected (an admin's role,
// branches, status and password stay) and cannot_disable_self.

type StaffRole = 'staff' | 'optometrist';

interface UserInput {
  fullName: string;
  email: string;
  // +639XXXXXXXXX
  phone: string;
  role: StaffRole;
  branchIds: string[];
}

// shortcut: one page of 100 accounts; page through it if the clinic ever has more.
export const listUsers = (filter: { role?: StaffAccount['role']; search?: string }) =>
  api<{ items: StaffAccount[] }>(
    `/users?${new URLSearchParams({
      pageSize: '100',
      ...(filter.role && { role: filter.role }),
      ...(filter.search && { search: filter.search }),
    })}`,
  ).then((res) => res.items);

// The one-time password, shown once, and whether it must be changed at first sign-in (the clinic
// settings decide this for new accounts).
export const createUser = (input: UserInput) =>
  api<{ temporaryPassword: string; user: { mustChangePassword: boolean } }>('/users', {
    method: 'POST',
    body: input,
  }).then((res) => ({
    password: res.temporaryPassword,
    mustChange: res.user.mustChangePassword,
  }));

export const updateUser = (id: string, changes: Partial<UserInput> & { isActive?: boolean }) =>
  api<StaffAccount>(`/users/${id}`, { method: 'PATCH', body: changes });

// Signs them out everywhere; returns the one-time password, shown once.
export const resetUserPassword = (id: string) =>
  api<{ temporaryPassword: string }>(`/users/${id}/reset-password`, { method: 'POST' }).then(
    (res) => res.temporaryPassword,
  );
