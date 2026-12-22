import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor, screen } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useSlotTimes, useVisitActions } from '@/features/appointments/useAppointments';
import { startFakeServer } from '@/test/fakeServer';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { currentToast } from '@/lib/undoToast';
import { fakeUser, renderWithProviders } from '@/test/render';
import type { Appointment } from '@/types/clinic';

vi.mock('@/mocks/demo', () => ({
  agenda: [],
  patients: [],
  doctors: ['Dr. Jun Bueza', 'Dr. Daisie Bueza'],
}));
startFakeServer();

const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: new QueryClient() }, children);

describe('useSlotTimes', () => {
  it('treats a doctor who is not scheduled that day as any doctor, so times still show', async () => {
    // Monday 1 Mar 2027 in Taguig: only Dr. Jun works there.
    const { result } = renderHook(
      () => useSlotTimes('b-taguig', '2027-03-01', 'Dr. Daisie Bueza', '9:00 AM'),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.doctor).toBeNull();
    expect(result.current.doctors.map((d) => d.name)).toEqual(['Dr. Jun Bueza']);
    expect(result.current.times.length).toBeGreaterThan(0);
    expect(result.current.chosen?.doctor).toBe('Dr. Jun Bueza');
  });

  it('asks nothing and says so without a branch', () => {
    const { result } = renderHook(() => useSlotTimes(undefined, '2027-03-02', null, ''), {
      wrapper,
    });
    expect(result.current.notice).toBe('Choose the branch you are working in first.');
  });
});

const server = startFakeServer('u-patient');

const visit: Appointment = {
  id: 'a1',
  patient: 'Pat Patient',
  branch: 'PASAY',
  day: '2099-12-03',
  time: '5:00 PM',
  service: 'Eye exam',
  doctor: null,
  status: 'Pending',
};

function Confirm() {
  const { confirm } = useVisitActions();
  return (
    <button type="button" onClick={() => confirm(visit)}>
      Confirm
    </button>
  );
}

describe('useVisitActions', () => {
  it("says what was done, whoever is signed in: a patient's step is never called a cancel", async () => {
    server.use(
      http.post('*/api/appointments/a1/confirm', () =>
        HttpResponse.json({
          id: 'a1',
          status: 'booked',
          startsAt: '2099-12-03T09:00:00Z',
          reason: 'Eye exam',
          notes: null,
          cancelledBy: null,
          cancelledAt: null,
          branch: { id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' },
          optometrist: null,
          patient: { id: 'P-001013', code: 'P-001013', fullName: 'Pat Patient' },
        }),
      ),
    );
    renderWithProviders(<Confirm />, { user: fakeUser({ role: 'patient' }) });
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await vi.waitFor(() => expect(currentToast()?.message).toBe("Pat Patient's visit confirmed"));
  });

  it("reloads the field-work queue too: a company visit's step moves it there", async () => {
    const reload = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    server.use(http.post('*/api/appointments/a1/confirm', () => HttpResponse.json({})));
    renderWithProviders(<Confirm />, { user: fakeUser({ role: 'staff' }) });
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await vi.waitFor(() =>
      expect(reload.mock.calls.map(([filters]) => filters?.queryKey?.[0])).toContain('field-work'),
    );
    reload.mockRestore();
  });
});
