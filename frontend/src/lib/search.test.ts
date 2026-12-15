import { describe, expect, it } from 'vitest';
import { matchesSearch } from '@/lib/search';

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
