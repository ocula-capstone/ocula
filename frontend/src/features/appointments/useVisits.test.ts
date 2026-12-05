import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useSlotTimes } from '@/features/appointments/useVisits';
import { startFakeServer } from '@/test/fake-server';

vi.mock('@/mocks/samples', () => ({
  agenda: [],
  patients: [],
  doctors: ['Dr. Jun Bueza', 'Dr. Daisie Bueza'],
}));
startFakeServer();

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: new QueryClient() }, children);

describe('useSlotTimes', () => {
  it('treats a doctor who is not scheduled that day as any doctor, so times still show', async () => {
    // Tuesday 2 Mar 2027 in Taguig: only Dr. Daisie works there.
    const { result } = renderHook(
      () => useSlotTimes('b-taguig', '2027-03-02', 'Dr. Jun Bueza', '9:00 AM'),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.doctor).toBeNull();
    expect(result.current.doctors.map((d) => d.name)).toEqual(['Dr. Daisie Bueza']);
    expect(result.current.times.length).toBeGreaterThan(0);
    expect(result.current.chosen?.doctor).toBe('Dr. Daisie Bueza');
  });

  it('asks nothing and says so without a branch', () => {
    const { result } = renderHook(() => useSlotTimes(undefined, '2027-03-02', null, ''), {
      wrapper,
    });
    expect(result.current.notice).toBe('Choose the branch you are working in first.');
  });
});
