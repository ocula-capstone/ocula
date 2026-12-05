import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DoctorDashboard } from '@/features/dashboard/DoctorDashboard';
import { PatientDashboard } from '@/features/dashboard/PatientDashboard';
import { StaffDashboard } from '@/features/dashboard/StaffDashboard';
import { startFakeServer } from '@/test/fake-server';
import { fakeUser, renderWithProviders } from '@/test/render';

// A clinic with no records yet: every dashboard must still render and say so. StaffDashboard.test
// covers the staff dashboard with data.
vi.mock('@/mocks/samples', () => ({
  examinationsThisWeek: 0,
  recalls: [],
  clinicClosesAt: null,
  patients: [],
  recentPatients: [],
  agenda: [],
  doctors: [],
  openSlots: [],
  receipts: [],
  jobStages: ['Ordered', 'In lab', 'Ready', 'Picked up'],
  jobOrders: [],
  scans: [],
  stock: [],
  myPatientNumber: null,
  myNextVisit: null,
  myExams: [],
}));

// The fake server, empty too (the booking window asks it for the branches).
startFakeServer('u-patient');

describe('dashboards with no data yet', () => {
  it('staff dashboard says there is nothing in the queue or to call', () => {
    renderWithProviders(<StaffDashboard />, { user: fakeUser({ role: 'staff' }) });
    expect(screen.getByText('No visits today')).toBeInTheDocument();
    expect(screen.getByText('No recalls to call')).toBeInTheDocument();
    expect(screen.getByText('Nothing needs attention')).toBeInTheDocument();
    expect(screen.getByText('Nothing booked next')).toBeInTheDocument();
  });

  it('doctor dashboard says the schedule is empty', () => {
    renderWithProviders(<DoctorDashboard />, { user: fakeUser({ role: 'optometrist' }) });
    expect(screen.getByText('No visits scheduled today')).toBeInTheDocument();
    expect(screen.getByText('No patients yet')).toBeInTheDocument();
  });

  it('patient dashboard greets like staff, then shows the visit, summary, records and frames', () => {
    renderWithProviders(<PatientDashboard />, {
      user: fakeUser({ role: 'patient', fullName: 'Pat Patient' }),
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Good \w+, Pat$/);
    for (const name of ['Latest prescription', 'Visit history', 'Find frames that suit you']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    }
    for (const label of ['Total visits', 'Last examination', 'Patient ID']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: 'Find my frames' })).toHaveAttribute(
      'href',
      '/me/frame-finder',
    );
  });

  it('patient dashboard renders with no visit booked and no records', () => {
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    expect(screen.getByText('No appointment booked')).toBeInTheDocument();
    expect(screen.getByText('No prescription yet')).toBeInTheDocument();
    expect(screen.getByText('No visits yet')).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
  });

  it('patient dashboard opens the booking window in place, without leaving the page', async () => {
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    await userEvent.click(screen.getByRole('button', { name: 'Book an appointment' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });
});
