import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSaved, reloadAllowed, writeSaved } from '@/lib/storage';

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

describe('reloadAllowed', () => {
  it('lets a missing page file reload once, not again in a loop, and again after a minute', () => {
    expect(reloadAllowed(1_000_000)).toBe(true);
    expect(reloadAllowed(1_002_000)).toBe(false);
    expect(reloadAllowed(1_061_000)).toBe(true);
  });

  it('never reloads when the tab cannot remember it did', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(reloadAllowed(1_000_000)).toBe(false);
  });
});
