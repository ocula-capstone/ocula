import { describe, expect, it } from 'vitest';
import { worksInBranch } from '@/features/branches/rules';

describe('worksInBranch', () => {
  it('holds staff and doctors to a branch, never the admin or a patient', () => {
    expect(worksInBranch('staff')).toBe(true);
    expect(worksInBranch('optometrist')).toBe(true);
    expect(worksInBranch('admin')).toBe(false);
    expect(worksInBranch('patient')).toBe(false);
  });
});
