import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { useVisitActions } from '@/features/appointments/useVisits';
import { currentToast } from '@/lib/undoToast';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';
import type { Appointment } from '@/types/clinic';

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
