import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { PatientProfilePage } from '@/features/patients/PatientProfilePage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// "Now" is Thursday 26 Nov 2026 in Manila. Ana has a final exam today (so a current prescription),
// a visit next week, a cancelled one later, a past one and an open recall.
vi.mock('@/mocks/samples', () => ({
  patients: [
    {
      id: 'uuid-1',
      code: 'P-000001',
      name: 'Ana Reyes',
      phone: '+639175550001',
      lastVisit: '2026-10-01',
      nextRecall: '2027-10-01',
      branch: 'MRB Optical Clinic Pasay',
      balance: 0,
      visits: 2,
    },
  ],
  scans: [
    {
      id: 's1',
      patient: 'Ana Reyes',
      branch: 'PASAY',
      time: '9:00 AM',
      od: ['-1.25', '-0.50', '90'],
      os: ['-1.00', '', ''],
      status: 'Exam done',
    },
  ],
  agenda: [
    {
      id: 'v1',
      patient: 'Ana Reyes',
      patientId: 'uuid-1',
      branch: 'PASAY',
      day: '2026-12-03',
      time: '5:00 PM',
      service: 'Eye exam',
      doctor: 'Dr. Jun Bueza',
      status: 'Booked',
    },
    {
      id: 'v2',
      patient: 'Ana Reyes',
      patientId: 'uuid-1',
      branch: 'TAGUIG',
      day: '2026-10-01',
      time: '10:00 AM',
      service: 'Eye exam',
      doctor: 'Dr. Daisie Bueza',
      status: 'Completed',
    },
    {
      id: 'v3',
      patient: 'Ana Reyes',
      patientId: 'uuid-1',
      branch: 'PASAY',
      day: '2026-12-20',
      time: '9:00 AM',
      service: 'Eye exam',
      doctor: 'Dr. Jun Bueza',
      status: 'Cancelled',
    },
  ],
  recalls: [
    {
      id: 'r1',
      patientId: 'uuid-1',
      patient: 'Ana Reyes',
      phone: null,
      hasAccount: false,
      reason: 'Annual eye exam',
      dueDate: '2026-12-01',
      daysOverdue: -5,
      state: 'pending',
      lastContactedOn: null,
    },
  ],
  doctors: [],
  openSlots: [],
}));

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
startFakeServer();

const open = (id: string, role: 'staff' | 'optometrist' = 'staff') =>
  renderWithProviders(
    <Routes>
      <Route path="/staff/patients/:id" element={<PatientProfilePage />} />
    </Routes>,
    { route: `/staff/patients/${id}`, user: fakeUser({ role }) },
  );
const section = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) });

describe('Patient record', () => {
  it("shows the patient's prescriptions, exams, visits, orders and recall", async () => {
    open('uuid-1');
    expect(await screen.findByRole('heading', { name: 'Ana Reyes' })).toBeInTheDocument();
    expect(within(section('Prescriptions')).getByText('Current')).toBeInTheDocument();
    expect(within(section('Exams')).getByText('Exam done')).toBeInTheDocument();
    const visits = section('Visits');
    expect(within(visits).getByText('Dec 3, 5:00 PM')).toBeInTheDocument();
    expect(within(visits).getByText('Eye exam · Dr. Daisie Bueza · Taguig')).toBeInTheDocument();
    // A later visit stays under Upcoming even when cancelled, soonest first.
    const upcoming = within(visits).getByRole('heading', { name: 'Upcoming' })
      .nextElementSibling as HTMLElement;
    expect(
      within(upcoming)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringContaining('Dec 3, 5:00 PM'),
      expect.stringContaining('Dec 20, 9:00 AM'),
    ]);
    expect(within(section('Orders')).getByText('No orders yet.')).toBeInTheDocument();
    expect(
      within(section('Checkup recalls')).getByText('Annual eye exam · due Tue, Dec 1'),
    ).toBeInTheDocument();
  });

  it('hides orders from doctors (the server sends none)', async () => {
    configureClient({ getAccessToken: () => 'access-u-doctor', refresh: async () => null });
    open('uuid-1', 'optometrist');
    await screen.findByRole('heading', { name: 'Ana Reyes' });
    expect(screen.queryByRole('region', { name: /^Orders/ })).toBeNull();
  });

  it('says so when the patient does not exist', async () => {
    open('nobody');
    expect(await screen.findByText('Patient not found.')).toBeInTheDocument();
  });
});
