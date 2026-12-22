import type { StaffAccount } from '@/types/auth';
import { formatManilaTime, formatShortDate, manilaDayKey } from '@/lib/dates';

// Not signed in yet: never signed in, or still on the one-time password they were given.
export const notSignedInYet = (u: StaffAccount) => u.mustChangePassword || !u.lastLoginAt;

// Admin accounts are never reset or disabled from the Users list.
export const canResetOrDisable = (u: StaffAccount) => u.role !== 'admin';

// "Last signed in Dec 14, 6:12 PM", or "Never signed in".
export const lastLoginWords = (u: StaffAccount) =>
  u.lastLoginAt
    ? `Last signed in ${formatShortDate(manilaDayKey(u.lastLoginAt))}, ${formatManilaTime(u.lastLoginAt)}`
    : 'Never signed in';
