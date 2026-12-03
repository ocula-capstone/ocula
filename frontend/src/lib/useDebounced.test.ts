import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDebounced } from '@/lib/useDebounced';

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
