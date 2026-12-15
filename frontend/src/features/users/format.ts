import { formatManilaTime, formatShortDate, manilaDayKey } from '@/lib/dates';
import type { StaffAccount } from '@/types/auth';

// "Last signed in Dec 14, 6:12 PM", or "Never signed in".
export const lastLoginWords = (u: StaffAccount) =>
  u.lastLoginAt
    ? `Last signed in ${formatShortDate(manilaDayKey(u.lastLoginAt))}, ${formatManilaTime(u.lastLoginAt)}`
    : 'Never signed in';
