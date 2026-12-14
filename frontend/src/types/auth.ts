import type { BranchRef } from '@/types/branch';

export type Role = 'admin' | 'staff' | 'optometrist' | 'patient';

export interface AuthUser {
  id: string;
  // Email is optional for patients. Phone is required for new accounts, but older ones may have
  // none.
  email: string | null;
  phone: string | null;
  fullName: string;
  role: Role;
  mustChangePassword: boolean;
  // A patient's record id ("P-001013"), which their visits are matched on. Missing until the
  // server sends it; the account id stands in.
  patientId?: string;
  // Branches the person works at. Admin: all. Patients: none.
  branches: BranchRef[];
}

// A clinic account as the admin's Users page shows it (GET /users): an admin, staff member or
// optometrist. A disabled one cannot sign in. Times are ISO; `lastLoginAt` is null until they do.
export interface StaffAccount extends Omit<AuthUser, 'patientId'> {
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResponse extends AuthTokens {
  user: AuthUser;
}

export interface LoginRequest {
  // An email or a mobile number; the server tells them apart.
  identifier: string;
  password: string;
}

export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
  phone: string;
  birthDate: string; // YYYY-MM-DD, in the past
  // The Data Privacy Notice was ticked; the server refuses a sign-up without it (422).
  privacyConsent: true;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}
