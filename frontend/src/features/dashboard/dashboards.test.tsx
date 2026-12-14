import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DoctorDashboard } from '@/features/dashboard/DoctorDashboard';
import { PatientDashboard } from '@/features/dashboard/PatientDashboard';
import { StaffDashboard } from '@/features/dashboard/StaffDashboard';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// A clinic with no records yet: every dashboard must still render and say so. StaffDashboard.test
// covers the staff dashboard with data.
vi.mock('@/mocks/samples', () => ({
  recalls: [],
  clinicClosesAt: null,
  patients: [],
  agenda: [],
  doctors: [],
  openSlots: [],
  receipts: [],
  jobOrders: [],
  scans: [],
  stock: [],
  myPatientNumber: null,
  myExams: [],
}));

// The fake server, empty too (the booking window asks it for the branches).
const server = startFakeServer('u-patient');

describe('dashboards with no data yet', () => {
  it('staff dashboard says there is nothing in the queue or to call', () => {
    renderWithProviders(<StaffDashboard />, { user: fakeUser({ role: 'staff' }) });
    expect(screen.getByText('No visits today')).toBeInTheDocument();
    expect(screen.getByText('No recalls to call')).toBeInTheDocument();
    expect(screen.getByText('Nothing needs attention')).toBeInTheDocument();
    expect(screen.getByText('Nothing booked next')).toBeInTheDocument();
  });

  it('doctor dashboard says the schedule is empty, with the counts from the server', async () => {
    renderWithProviders(<DoctorDashboard />, { user: fakeUser({ role: 'optometrist' }) });
    expect(screen.getByText('No visits scheduled today')).toBeInTheDocument();
    expect(await screen.findByText('No patients yet')).toBeInTheDocument();
    for (const name of ['Examinations', 'Total records']) {
      expect(await within(screen.getByRole('group', { name })).findByText('0')).toBeInTheDocument();
    }
  });

  it('staff and doctors have the EOD report button on their dashboard (it is not in the menu)', () => {
    const staff = renderWithProviders(<StaffDashboard />, { user: fakeUser({ role: 'staff' }) });
    expect(screen.getByRole('button', { name: 'EOD report' })).toBeInTheDocument();
    staff.unmount();
    renderWithProviders(<DoctorDashboard />, { user: fakeUser({ role: 'optometrist' }) });
    expect(screen.getByRole('button', { name: 'EOD report' })).toBeInTheDocument();
  });

  it('patient dashboard greets like staff, then shows the visit, summary and records', () => {
    renderWithProviders(<PatientDashboard />, {
      user: fakeUser({ role: 'patient', fullName: 'Pat Patient' }),
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Good \w+, Pat$/);
    for (const name of ['Latest prescription', 'Visit history']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    for (const label of ['Total visits', 'Last examination', 'Patient ID']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    // Frame finder is not built yet, so the dashboard does not advertise it.
    expect(screen.queryByRole('link', { name: 'Find my frames' })).toBeNull();
  });

  it('patient dashboard renders with no visit booked and no records', async () => {
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    expect(await screen.findByText('No appointment booked')).toBeInTheDocument();
    expect(screen.getByText('No prescription yet')).toBeInTheDocument();
    expect(screen.getByText('No visits yet')).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
  });

  it('patient dashboard shows their next visit from the server, saying when it is pending', async () => {
    server.use(
      http.get('*/api/me/appointments', () =>
        HttpResponse.json({
          upcoming: [
            {
              id: 'a1',
              status: 'pending',
              startsAt: '2099-12-03T09:00:00Z', // 5:00 PM in Manila
              reason: 'Eye exam',
              notes: null,
              cancelledBy: null,
              cancelledAt: null,
              branch: { id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' },
              optometrist: null,
              patient: { id: 'p1', code: 'P-000001', fullName: 'Pat Patient' },
            },
          ],
          past: [],
        }),
      ),
    );
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    expect(await screen.findByRole('heading', { name: 'Eye exam' })).toBeInTheDocument();
    expect(
      screen.getByText('Thursday, Dec 3 · 5:00 PM · Pasay · Waiting for the clinic to confirm'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reschedule or cancel' })).toBeInTheDocument();
  });

  it('patient dashboard opens the booking window in place, without leaving the page', async () => {
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Book an appointment' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
