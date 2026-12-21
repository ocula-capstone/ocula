import { describe, expect, it, vi } from 'vitest';
import { mergeLoads } from '@/lib/load';

const load = (isLoading: boolean, error: unknown = null) => ({ isLoading, error, retry: vi.fn() });

describe('mergeLoads', () => {
  it('is loading while any load is, and done when all are', () => {
    expect(mergeLoads(load(false), load(true)).isLoading).toBe(true);
    expect(mergeLoads(load(false), load(false))).toMatchObject({ isLoading: false, error: null });
  });

  it('takes the first error, even while another load is still going', () => {
    const failed = new Error('down');
    expect(mergeLoads(load(true), load(false, failed), load(false, 'later')).error).toBe(failed);
  });

  it('retries every load', () => {
    const loads = [load(false), load(false, 'x')];
    mergeLoads(...loads).retry();
    for (const l of loads) expect(l.retry).toHaveBeenCalledOnce();
  });
});
