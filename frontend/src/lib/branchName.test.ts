import { describe, expect, it } from 'vitest';
import { shortBranchName, branchCardText } from '@/lib/branchName';

describe('shortBranchName', () => {
  it('shortens the clinic branch names for the top bar', () => {
    expect(shortBranchName('MRB Optical Clinic Pasay')).toBe('MRB Optical · Pasay');
    expect(shortBranchName('MRB Optical Clinic Taguig')).toBe('MRB Optical · Taguig');
  });

  it('leaves any other name as it is', () => {
    expect(shortBranchName('Main branch')).toBe('Main branch');
  });
});

describe('branchCardText', () => {
  it('splits a clinic branch into a title and "<place> branch"', () => {
    expect(branchCardText('MRB Optical Clinic Pasay')).toEqual({
      mark: 'MR',
      title: 'MRB Optical Clinic',
      sub: 'Pasay branch',
    });
  });

  it('uses the whole name when it does not follow that pattern', () => {
    expect(branchCardText('Main branch')).toEqual({ mark: 'MA', title: 'Main branch', sub: '' });
  });
});
