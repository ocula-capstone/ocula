import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useSaveVisit, useSlotTimes } from '@/features/appointments/useVisits';
import { startFakeServer } from '@/test/fakeServer';

vi.mock('@/mocks/samples', () => ({
  agenda: [],
  patients: [],
  doctors: ['Dr. Jun Bueza', 'Dr. Daisie Bueza'],
}));
startFakeServer();

// The booking and the recall close are watched, not sent.
const calls = vi.hoisted(() => ({ book: vi.fn(), markBooked: vi.fn() }));
vi.mock('@/api/appointments', async (original) => ({
  ...(await original<typeof import('@/api/appointments')>()),
  bookAppointment: async (input: unknown) => (calls.book(input), { id: 'a-new', doctor: null }),
}));
vi.mock('@/api/recalls', async (original) => ({
  ...(await original<typeof import('@/api/recalls')>()),
  markBooked: (id: string) => calls.markBooked(id),
}));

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

describe('useSaveVisit', () => {
  const visit = {
    patientId: 'p-1',
    branchId: 'b-pasay',
    startsAt: '2027-03-02T09:00:00+08:00',
    optometristId: 'd-1',
    reason: 'Eye exam',
  };

  it('closes the recall the visit was booked from', async () => {
    calls.markBooked.mockResolvedValue({});
    const { result } = renderHook(() => useSaveVisit(), { wrapper });
    await result.current.mutateAsync({ ...visit, recallId: 'r-1' });
    expect(calls.book).toHaveBeenCalled();
    expect(calls.markBooked).toHaveBeenCalledWith('r-1');
  });

  it('still counts the booking when only closing the recall fails', async () => {
    calls.markBooked.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useSaveVisit(), { wrapper });
    await expect(result.current.mutateAsync({ ...visit, recallId: 'r-2' })).resolves.toBeTruthy();
  });
});
