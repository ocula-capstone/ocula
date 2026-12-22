import { screen, within } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { MyRecordsPage } from '@/features/exams/MyRecordsPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// "Now" is Thursday 26 Nov 2026 in Manila. The signed-in patient (P-001013) has two final exams: one
// last month and one in 2025, whose prescription ran out 12 months later. Someone else's exam must
// not show.
vi.mock('@/mocks/demo', () => {
  const exam = (id: string, patientId: string, day: string, diagnosis: string, notes?: string) => ({
    id,
    patientId,
    day,
    time: '10:00 AM',
    doctor: 'Dr. Jun Bueza',
    branch: 'PASAY',
    diagnosis,
    od: ['-1.25', '-0.50', '180'],
    os: ['-1.00', '', ''],
    notes,
  });
  return {
    agenda: [],
    doctors: [],
    jobOrders: [],
    receipts: [],
    recalls: [],
    stock: [],
    patients: [],
    scans: [],
    myExams: [
      exam('e-new', 'P-001013', '2026-10-20', 'Mild myopia, stable.', 'Wear them full time.'),
      exam('e-old', 'P-001013', '2025-06-03', 'Early presbyopia.'),
      exam('e-other', 'P-2', '2026-11-01', 'Not yours.'),
    ],
  };
});

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));

const server = startFakeServer('u-patient');
const patient = fakeUser({ id: 'u-patient', role: 'patient' });

describe('My records', () => {
  it('lists their final exams newest first, and marks the expired prescription', async () => {
    renderWithProviders(<MyRecordsPage />, { user: patient });
    expect(await screen.findByText('Mild myopia, stable.')).toBeInTheDocument();
    expect(screen.getByText('Early presbyopia.')).toBeInTheDocument();
    expect(screen.queryByText('Not yours.')).toBeNull();
    const exams = screen.getAllByRole('heading', { level: 2, name: /^(Oct|Jun)/ });
    expect(exams.map((h) => h.textContent)).toEqual(['Oct 20', 'Jun 3, 2025']);

    const rx = within(screen.getByRole('region', { name: /Prescriptions/ }));
    const [current, old] = rx.getAllByRole('listitem');
    expect(within(current).queryByText('Expired')).toBeNull();
    expect(within(current).getByText(/Expires Oct 20, 2027/)).toBeInTheDocument();
    expect(within(old).getByText('Expired')).toBeInTheDocument();
    expect(within(old).getAllByText('-1.25')).toHaveLength(1);
    // The doctor's notes show under the prescription that has them, and nothing under the other.
    expect(within(current).getByText('Wear them full time.')).toBeInTheDocument();
    expect(within(old).queryByText('Wear them full time.')).toBeNull();
  });

  it('says when there are no records yet', async () => {
    server.use(
      http.get('*/api/me/exams', () => HttpResponse.json([])),
      http.get('*/api/me/prescriptions', () => HttpResponse.json([])),
    );
    renderWithProviders(<MyRecordsPage />, { user: patient });
    expect(await screen.findByText('No records yet')).toBeInTheDocument();
  });

  it('keeps the exams on screen when only the prescriptions fail, with Try again on those', async () => {
    server.use(http.get('*/api/me/prescriptions', () => HttpResponse.json({}, { status: 500 })));
    renderWithProviders(<MyRecordsPage />, { user: patient });
    const rx = within(await screen.findByRole('region', { name: /Prescriptions/ }));
    expect(
      within(await rx.findByRole('alert')).getByRole('button', { name: 'Try again' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Mild myopia, stable.')).toBeInTheDocument();
    expect(screen.queryByText('Loading your records…')).toBeNull();
  });

  it('says when the records could not be loaded, with Try again', async () => {
    server.use(http.get('*/api/me/exams', () => HttpResponse.json({}, { status: 500 })));
    renderWithProviders(<MyRecordsPage />, { user: patient });
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
