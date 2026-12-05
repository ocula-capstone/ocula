import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EodReportPage } from '@/features/reports/EodReportPage';
import { Route, Routes } from 'react-router';
import { startFakeServer } from '@/test/fake-server';
import { fakeUser, renderWithProviders } from '@/test/render';

// "Now" is Thursday 26 Nov 2026 in Manila.
vi.mock('@/mocks/samples', () => {
  const v = (id: string, patient: string, status: string, day = '2026-11-26') => ({
    id,
    patient,
    branch: 'PASAY',
    day,
    time: '10:00 AM',
    service: 'Eye exam',
    doctor: null,
    status,
  });
  return {
    openSlots: [],
    scans: [],
    doctorSchedule: [],
    jobOrders: [],
    jobStages: ['Ordered', 'In lab', 'Ready', 'Picked up'],
    stock: [],
    agenda: [
      v('1', 'Closed Visit', 'Completed'),
      v('2', 'Cancelled Visit', 'Cancelled'),
      v('3', 'Missed Visit', 'No-show'),
      v('4', 'Booked Visit', 'Booked'),
      v('5', 'Waiting Visit', 'Waiting'),
      v('6', 'Exam Visit', 'In exam'),
      v('7', 'Ready Visit', 'Exam done'),
      v('8', 'Tomorrow Visit', 'Booked', '2026-11-27'),
    ],
  };
});

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));

// Today's visits come from the fake server, like the real one.
startFakeServer();

describe('End-of-day report: needs attention', () => {
  it('lists every visit today that is not Completed, Cancelled or No-show', async () => {
    renderWithProviders(<EodReportPage />, {
      user: fakeUser({
        role: 'staff',
        branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
      }),
    });
    const panel = screen.getByRole('heading', { name: /Needs attention/ }).closest('section')!;
    await within(panel).findByText('Booked Visit');
    for (const name of ['Booked Visit', 'Waiting Visit', 'Exam Visit', 'Ready Visit']) {
      expect(within(panel).getByText(name)).toBeInTheDocument();
    }
    for (const name of ['Closed Visit', 'Cancelled Visit', 'Missed Visit', 'Tomorrow Visit']) {
      expect(within(panel).queryByText(name)).toBeNull();
    }
  });
});

describe('End-of-day report: links', () => {
  it('"See inventory" opens Inventory in the area the report is in', () => {
    for (const [role, area] of [
      ['staff', 'staff'],
      ['optometrist', 'doctor'],
    ] as const) {
      // Inside a route, as in the app: the link resolves against the report's own address.
      const view = renderWithProviders(
        <Routes>
          <Route path="/:area/reports" element={<EodReportPage />} />
        </Routes>,
        {
          user: fakeUser({ role }),
          route: `/${area}/reports`,
        },
      );
      expect(screen.getByRole('link', { name: 'See inventory' })).toHaveAttribute(
        'href',
        `/${area}/inventory`,
      );
      view.unmount();
    }
  });
});

describe('End-of-day report: an empty day', () => {
  it('says there are no visits and nothing to restock', () => {
    // Saturday 28 Nov has no visits in the rows above.
    vi.setSystemTime(new Date('2026-11-28T07:00:00Z'));
    try {
      renderWithProviders(<EodReportPage />, { user: fakeUser({ role: 'optometrist' }) });
      expect(screen.getByText('No visits today')).toBeInTheDocument();
      expect(screen.getByText('Nothing to restock')).toBeInTheDocument();
    } finally {
      vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
    }
  });
});
