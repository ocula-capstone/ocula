import { describe, expect, it } from 'vitest';
import {
  formatDocNo,
  plural,
  formatPhone,
  normalizePhone,
  shortBranchName,
  branchCardText,
  matchesSearch,
  pageItems,
  statusTone,
} from '@/lib/format';

describe('formatDocNo', () => {
  it('pads to six digits', () => {
    expect(formatDocNo('P', 123)).toBe('P-000123');
    expect(formatDocNo('OR', 1)).toBe('OR-000001');
  });

  it('does not truncate longer numbers', () => {
    expect(formatDocNo('JO', 1234567)).toBe('JO-1234567');
  });
});

describe('plural', () => {
  it('counts with the singular for one and the plural otherwise', () => {
    expect(plural(1, 'day')).toBe('1 day');
    expect(plural(0, 'day')).toBe('0 days');
    expect(plural(3, 'week')).toBe('3 weeks');
    expect(plural(2, 'invoice', 'invoices')).toBe('2 invoices');
    expect(plural(1, 'person', 'people')).toBe('1 person');
    expect(plural(1248, 'patient')).toBe('1,248 patients');
  });
});

describe('normalizePhone', () => {
  it('turns every accepted way of typing a number into +639XXXXXXXXX', () => {
    for (const typed of ['09171234567', '9171234567', '+63 917-123-4567', ' +639171234567 ']) {
      expect(normalizePhone(typed)).toBe('+639171234567');
    }
  });

  it('returns null for anything that is not a mobile number', () => {
    for (const typed of ['', 'staff@ocula.test', '0817123456', '091712345', undefined]) {
      expect(normalizePhone(typed)).toBeNull();
    }
  });
});

describe('formatPhone', () => {
  it('writes a stored number the way the desk reads it', () => {
    expect(formatPhone('+639175550101')).toBe('0917 555 0101');
    expect(formatPhone('09175550101')).toBe('0917 555 0101');
  });

  it('leaves anything that is not a PH mobile as it is', () => {
    expect(formatPhone('8123-4567')).toBe('8123-4567');
  });
});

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

describe('matchesSearch', () => {
  it('matches every typed word anywhere, whatever the case', () => {
    expect(matchesSearch('ana reyes', 'Ana Reyes', '0917 555 0101')).toBe(true);
    expect(matchesSearch('ana santos', 'Ana Reyes')).toBe(false);
  });

  it('finds a phone number typed without the spaces or dashes it is stored with', () => {
    expect(matchesSearch('09175550101', 'Ana Reyes', '0917 555 0101')).toBe(true);
    expect(matchesSearch('0917-555-0101', 'Ana Reyes', '0917 555 0101')).toBe(true);
    expect(matchesSearch('09175550102', 'Ana Reyes', '0917 555 0101')).toBe(false);
  });

  it('an empty search matches everything', () => {
    expect(matchesSearch('  ', 'Ana Reyes')).toBe(true);
  });
});

describe('pageItems', () => {
  it('shows every page when there are few', () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageItems(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('keeps first, last and the pages around the current one, with gaps as ellipses', () => {
    expect(pageItems(1, 25)).toEqual([1, 2, 3, '…', 25]);
    expect(pageItems(2, 25)).toEqual([1, 2, 3, '…', 25]);
    expect(pageItems(13, 25)).toEqual([1, '…', 12, 13, 14, '…', 25]);
    expect(pageItems(24, 25)).toEqual([1, '…', 23, 24, 25]);
    expect(pageItems(25, 25)).toEqual([1, '…', 23, 24, 25]);
  });

  it('does not hide a single page behind an ellipsis', () => {
    expect(pageItems(5, 9)).toEqual([1, '…', 4, 5, 6, '…', 9]);
    expect(pageItems(4, 9)).toEqual([1, 2, 3, 4, 5, '…', 9]);
  });
});

describe('statusTone', () => {
  it('gives each step of a visit its own colour, the same on every screen', () => {
    expect(statusTone('Booked')).toBe('neutral');
    expect(statusTone('Waiting')).toBe('warning');
    expect(statusTone('In exam')).toBe('info');
    expect(statusTone('Exam done')).toBe('success');
    expect(statusTone('Completed')).toBe('brand');
    expect(statusTone('Cancelled')).toBe('neutral');
    expect(statusTone('No-show')).toBe('danger');
  });

  it('leaves a word it does not know neutral', () => {
    expect(statusTone('Something else')).toBe('neutral');
  });
});
