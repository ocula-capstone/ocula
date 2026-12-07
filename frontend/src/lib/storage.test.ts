import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSaved, writeSaved } from '@/lib/storage';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe('saved data', () => {
  it('writes, reads back and removes, in local or session storage', () => {
    expect(writeSaved('k', 'v')).toBe(true);
    expect(readSaved('k')).toBe('v');
    writeSaved('t', 'tab', 'session');
    expect(readSaved('t', 'session')).toBe('tab');
    expect(readSaved('t')).toBeNull();
    writeSaved('k', null);
    expect(readSaved('k')).toBeNull();
  });

  it('never throws when the browser blocks or fills storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(readSaved('k')).toBeNull();
    expect(writeSaved('k', 'v')).toBe(false);
  });
});
