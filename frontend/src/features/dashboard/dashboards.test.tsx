import userEvent from '@testing-library/user-event';
import { HttpResponse, delay, http } from 'msw';
import { screen, within } from '@testing-library/react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { DoctorDashboard } from '@/features/dashboard/DoctorDashboard';
import { PatientDashboard } from '@/features/dashboard/PatientDashboard';
import { StaffDashboard } from '@/features/dashboard/StaffDashboard';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// A clinic with no records yet: every dashboard must still render and say so. StaffDashboard.test
// covers the staff dashboard with data.
vi.mock('@/mocks/demo', () => ({
  recalls: [],
  patients: [],
  agenda: [],
  doctors: [],
  openSlots: [],
  receipts: [],
  jobOrders: [],
  scans: [],
  stock: [],
  myExams: [],
}));

// The fake server, empty too (the booking window asks it for the branches).
const server = startFakeServer('u-patient');
// A clinic dashboard's test signs in to the fake server as that account (the server refuses the
// clinic lists to a patient), then back as the patient.
const signInAs = (id: string) => {
  const as = (who: string) =>
    configureClient({ getAccessToken: () => `access-${who}`, refresh: async () => null });
  as(id);
  onTestFinished(() => as('u-patient'));
};
// The patient's own file (the empty clinic has no patient list to find it in).
const myFile = http.get('*/api/me/patient', () => HttpResponse.json({ code: 'P-001013' }));

// A final exam as GET /me/exams lists it.
const numbers = {
  odSphere: -1.25,
  odCylinder: -0.5,
  odAxis: 180,
  odAdd: null,
  osSphere: -1,
  osCylinder: null,
  osAxis: null,
  osAdd: null,
  pd: 62,
};
const exam = (id: string, examinedAt: string) => ({
  ...numbers,
  id,
  examinedAt,
  branch: { code: 'TAGUIG', name: 'MRB Optical Clinic Taguig' },
  optometrist: 'Dr. Jun Bueza',
  chiefComplaint: null,
  odVa: null,
  osVa: null,
  diagnosis: null,
  recommendations: null,
});

describe('dashboards with no data yet', () => {
  it('staff dashboard says there is nothing in the queue or to call', async () => {
    signInAs('u-staff');
    renderWithProviders(<StaffDashboard />, { user: fakeUser({ role: 'staff' }) });
    expect(await screen.findByText('No visits today')).toBeInTheDocument();
    expect(await screen.findByText('No recalls to call')).toBeInTheDocument();
    expect(await screen.findByText('Nothing needs attention')).toBeInTheDocument();
    expect(screen.getByText('Nothing booked next')).toBeInTheDocument();
  });

  it('doctor dashboard says the schedule is empty, with the counts from the server', async () => {
    signInAs('u-doctor');
    renderWithProviders(<DoctorDashboard />, { user: fakeUser({ role: 'optometrist' }) });
    expect(await screen.findByText('No visits scheduled today')).toBeInTheDocument();
    expect(await screen.findByText('No patients yet')).toBeInTheDocument();
    for (const name of ['Examinations', 'Total records']) {
      expect(await within(screen.getByRole('group', { name })).findByText('0')).toBeInTheDocument();
    }
  });

  it('doctor dashboard says its panels are loading, then shows a failed one with Try again', async () => {
    server.use(http.get('*/api/appointments', () => delay('infinite')));
    server.use(http.get('*/api/patients', () => delay('infinite')));
    const view = renderWithProviders(<DoctorDashboard />, {
      user: fakeUser({ role: 'optometrist' }),
    });
    expect(await screen.findAllByText('Loading…')).toHaveLength(2);
    view.unmount();
    server.use(http.get('*/api/appointments', () => HttpResponse.json({}, { status: 500 })));
    server.use(http.get('*/api/patients', () => HttpResponse.json({}, { status: 500 })));
    renderWithProviders(<DoctorDashboard />, { user: fakeUser({ role: 'optometrist' }) });
    for (const name of ['Schedule', 'Recent patients']) {
      const panel = screen.getByRole('region', { name: new RegExp(`^${name}`) });
      expect(await within(panel).findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    }
    expect(screen.queryByText('No visits scheduled today')).toBeNull();
    expect(screen.getByRole('group', { name: "Today's patients" })).toHaveTextContent('—');
    expect(screen.queryByText(/0 completed/)).toBeNull();
    expect(screen.getByRole('heading', { name: /^Schedule/ })).toHaveTextContent(/^Schedule$/);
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
    server.use(myFile);
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    expect(await screen.findByText('No appointment booked')).toBeInTheDocument();
    expect(await screen.findByText('No prescription yet')).toBeInTheDocument();
    expect(screen.getByText('No visits yet')).toBeInTheDocument();
    expect(await screen.findByText('P-001013')).toBeInTheDocument();
  });

  it('patient dashboard shows their exams, latest prescription and patient ID from the server', async () => {
    server.use(
      myFile,
      http.get('*/api/me/exams', () =>
        HttpResponse.json([exam('e2', '2025-06-03T02:00:00Z'), exam('e1', '2024-12-01T02:00:00Z')]),
      ),
      http.get('*/api/me/prescriptions', () =>
        HttpResponse.json([
          {
            ...numbers,
            id: 'rx2',
            type: 'spectacles',
            examId: 'e2',
            prescribedBy: 'Dr. Jun Bueza',
            notes: null,
            issuedAt: '2025-06-03T02:00:00Z',
            expiresAt: '2026-06-03',
            isExpired: true,
          },
        ]),
      ),
    );
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    const fact = (label: string) => screen.getByText(label).parentElement!;
    expect(await within(fact('Total visits')).findByText('2')).toBeInTheDocument();
    expect(within(fact('Last examination')).getByText('Jun 3, 2025')).toBeInTheDocument();
    expect(within(fact('Last examination')).getByText('Taguig branch')).toBeInTheDocument();
    expect(await within(fact('Patient ID')).findByText('P-001013')).toBeInTheDocument();
    const rx = within(screen.getByRole('region', { name: 'Latest prescription' }));
    expect(rx.getByText('Jun 3, 2025 · Dr. Jun Bueza · Expired')).toBeInTheDocument();
    expect(rx.getByRole('cell', { name: '-1.25' })).toBeInTheDocument();
    expect(rx.getByText('PD 62 mm')).toBeInTheDocument();
    const history = within(screen.getByRole('region', { name: 'Visit history' }));
    expect(history.getAllByRole('listitem')).toHaveLength(2);
  });

  it('patient dashboard shows a failed records load as failed, never as an empty record', async () => {
    server.use(
      myFile,
      http.get('*/api/me/exams', () => HttpResponse.json({}, { status: 500 })),
    );
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    const history = within(screen.getByRole('region', { name: 'Visit history' }));
    expect(await history.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    const fact = (label: string) => screen.getByText(label).parentElement!;
    expect(within(fact('Total visits')).getByText('—')).toBeInTheDocument();
    expect(within(fact('Last examination')).getByText('—')).toBeInTheDocument();
    for (const empty of ['No visits yet', 'None yet', '0']) {
      expect(screen.queryByText(empty)).toBeNull();
    }
  });

  it('patient dashboard says nothing about the last exam while the exams load', async () => {
    server.use(
      myFile,
      http.get('*/api/me/exams', () => delay('infinite')),
    );
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    const last = within(screen.getByText('Last examination').parentElement!);
    expect(await last.findByText('…')).toBeInTheDocument();
    expect(screen.queryByText('Not examined yet')).toBeNull();
  });

  it('patient dashboard still counts the visits when the prescriptions fail to load', async () => {
    server.use(
      myFile,
      http.get('*/api/me/exams', () => HttpResponse.json([exam('e1', '2025-06-03T02:00:00Z')])),
      http.get('*/api/me/prescriptions', () => HttpResponse.json({}, { status: 500 })),
    );
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    const fact = (label: string) => screen.getByText(label).parentElement!;
    expect(await within(fact('Total visits')).findByText('1')).toBeInTheDocument();
    const rx = within(screen.getByRole('region', { name: 'Latest prescription' }));
    expect(await rx.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    const history = within(screen.getByRole('region', { name: 'Visit history' }));
    expect(history.getAllByRole('listitem')).toHaveLength(1);
  });

  it('patient dashboard captions a contact-lens prescription as one', async () => {
    server.use(
      myFile,
      http.get('*/api/me/prescriptions', () =>
        HttpResponse.json([
          {
            odSphere: -1.25,
            odCylinder: null,
            odAxis: null,
            odAdd: null,
            osSphere: -1,
            osCylinder: null,
            osAxis: null,
            osAdd: null,
            pd: null,
            id: 'rx3',
            type: 'contact_lens',
            examId: null,
            prescribedBy: null,
            issuedAt: '2025-06-03T02:00:00Z',
            expiresAt: null,
            isExpired: false,
          },
        ]),
      ),
    );
    renderWithProviders(<PatientDashboard />, { user: fakeUser({ role: 'patient' }) });
    expect(
      await screen.findByRole('table', { name: 'Contact lens prescription, Jun 3, 2025' }),
    ).toBeInTheDocument();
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
