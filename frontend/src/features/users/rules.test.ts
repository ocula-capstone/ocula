import { describe, expect, it } from 'vitest';
import { canResetOrDisable } from '@/features/users/rules';
import type { StaffAccount } from '@/types/auth';

const account = (role: StaffAccount['role']) => ({ role }) as StaffAccount;

describe('canResetOrDisable', () => {
  it('lets the admin reset or disable staff and doctors, never an admin account', () => {
    expect(canResetOrDisable(account('staff'))).toBe(true);
    expect(canResetOrDisable(account('optometrist'))).toBe(true);
    expect(canResetOrDisable(account('admin'))).toBe(false);
  });
});
