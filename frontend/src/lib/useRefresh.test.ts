import { expect, it, describe, vi, afterEach } from 'vitest';
import { cardValue, REFRESH, shouldRetry, mergeLoads, useDebounced } from '@/lib/useRefresh';
import { ApiError } from '@/api/client';
import { act, renderHook } from '@testing-library/react';

// Every first key a query is kept under, read from the source (queryKey: ['x', … and
// branchQuery('x', …), so a typo or a renamed key in the table fails here.
const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.*'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const known = new Set(
  Object.values(sources).flatMap((code) =>
    [...code.matchAll(/(?:queryKey: \[|branchQuery\()'([a-z-]+)'/g)].map((m) => m[1]),
  ),
);

// What the server changes, read in backend/src: a walk-in holds its slot (not in the field-work
// queue, which lists field visits only); a no-show shows in the patient's record and the queue
// follows the visit lists; a recalls run adds
// to the patient list's next recall.
it('reloads what each change moves on the server', () => {
  expect(REFRESH.walkIn).toEqual(['appointments', 'slots', 'patients']);
  expect(REFRESH.noShows).toEqual(['appointments', 'patients', 'field-work']);
  expect(REFRESH).not.toHaveProperty('recallRun');
});

it('refreshes only keys some query is kept under', () => {
  expect(known.size).toBeGreaterThan(10);
  for (const [group, keys] of Object.entries(REFRESH))
    for (const key of keys) expect(known, `${group}: ${key}`).toContain(key);
});

describe('shouldRetry', () => {
  it('does not retry 4xx errors, which will fail the same way again', () => {
    expect(shouldRetry(0, new ApiError(404, 'not_found', 'Not found'))).toBe(false);
    expect(shouldRetry(0, new ApiError(422, 'validation_failed', 'Bad input'))).toBe(false);
  });

  it('retries server errors twice, then stops', () => {
    const error = new ApiError(500, 'server_error', 'Server down');
    expect(shouldRetry(0, error)).toBe(true);
    expect(shouldRetry(1, error)).toBe(true);
    expect(shouldRetry(2, error)).toBe(false);
  });

  it('retries network errors twice, then stops', () => {
    const error = new ApiError(0, 'network_error', 'Offline');
    expect(shouldRetry(1, error)).toBe(true);
    expect(shouldRetry(2, error)).toBe(false);
  });
});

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

afterEach(() => vi.useRealTimers());

describe('useDebounced', () => {
  it('starts with the value it is given, with no wait', () => {
    const { result } = renderHook(() => useDebounced('ana', 300));
    expect(result.current).toBe('ana');
  });

  it('only takes a new value once it has stopped changing for the wait', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useDebounced(value, 300), {
      initialProps: { value: '' },
    });
    rerender({ value: 'a' });
    act(() => vi.advanceTimersByTime(200));
    rerender({ value: 'an' });
    act(() => vi.advanceTimersByTime(200));
    // Still typing: nothing passed on yet.
    expect(result.current).toBe('');
    act(() => vi.advanceTimersByTime(100));
    expect(result.current).toBe('an');
  });
});

describe('cardValue', () => {
  it('shows … while loading, — when it failed, else the number', () => {
    expect(cardValue({ isLoading: true, error: null }, () => '3')).toBe('…');
    expect(cardValue({ isLoading: false, error: new Error('x') }, () => '3')).toBe('—');
    expect(cardValue({ isLoading: false, error: null }, () => '3')).toBe('3');
  });
});
