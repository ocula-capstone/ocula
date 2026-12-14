import type { StaffAccount } from '@/types/auth';

// Not signed in yet: never signed in, or still on the one-time password they were given.
export const notSignedInYet = (u: StaffAccount) => u.mustChangePassword || !u.lastLoginAt;
