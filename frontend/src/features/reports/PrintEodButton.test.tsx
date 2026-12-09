import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PrintEodButton } from '@/features/reports/PrintEodButton';
import { startFakeServer } from '@/test/fakeServer';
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
    jobOrders: [],
    patients: [],
    // One item out of stock, one fine.
    stock: [
      { sku: 'FR-1', item: 'Round frame', category: 'Frames', qty: 0, min: 5 },
      { sku: 'FR-2', item: 'Aviator frame', category: 'Frames', qty: 20, min: 5 },
    ],
    agenda: [
      v('1', 'Closed Visit', 'Completed'),
      v('2', 'Cancelled Visit', 'Cancelled'),
      v('4', 'Booked Visit', 'Booked'),
      v('5', 'Waiting Visit', 'Waiting'),
      v('8', 'Tomorrow Visit', 'Booked', '2026-11-27'),
    ],
  };
});

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
const server = startFakeServer();

const print = vi.fn();
vi.stubGlobal('print', print);
afterEach(() => print.mockClear());

const pasay = [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }];
const sheet = () => document.querySelector('.print-sheet') as HTMLElement | null;

async function pressAndPrint() {
  renderWithProviders(<PrintEodButton className="" />, {
    user: fakeUser({ role: 'staff', fullName: 'Sam Staff', branches: pasay }),
  });
  await userEvent.click(screen.getByRole('button', { name: 'EOD report' }));
  await vi.waitFor(() => expect(print).toHaveBeenCalledOnce());
  return within(sheet()!);
}

describe('EOD report button', () => {
  it('prints today straight away as a report sheet, and removes it after', async () => {
    const page = await pressAndPrint();
    expect(page.getByText('Pasay branch')).toBeInTheDocument();
    // Patients who came in (checked in or further), not booked, cancelled or tomorrow's.
    expect(page.getByText('3. Patients who visited (2)')).toBeInTheDocument();
    expect(page.getByText('Closed Visit')).toBeInTheDocument();
    expect(page.getByText('Waiting Visit')).toBeInTheDocument();
    expect(page.queryByText('Booked Visit')).toBeNull();
    // Stock to reorder, and who prepared it.
    expect(page.getByText('Round frame')).toBeInTheDocument();
    expect(page.queryByText('Aviator frame')).toBeNull();
    expect(page.getByText('Prepared by: Sam Staff')).toBeInTheDocument();
    // The day's revenue, with payments as the total.
    expect(page.getByText('Payments received').nextSibling).toHaveTextContent('9,800');
    expect(page.getByText('GCash').nextSibling).toHaveTextContent('3,000');
    act(() => void window.dispatchEvent(new Event('afterprint')));
    expect(sheet()).toBeNull();
  });

  it('says revenue is not available when the server sends none (question 16)', async () => {
    server.use(
      http.get('*/api/reports/eod/preview', () =>
        HttpResponse.json({
          jobOrders: { pending: 0, atLab: 0, ready: 0, releasedToday: 0, overdue: 0 },
          stock: { low: [] },
          money: null,
        }),
      ),
    );
    const page = await pressAndPrint();
    expect(page.getByText('Revenue not available.')).toBeInTheDocument();
    act(() => void window.dispatchEvent(new Event('afterprint')));
  });

  it('a failed report prints nothing and the button works again', async () => {
    server.use(
      http.get('*/api/reports/eod/preview', () =>
        HttpResponse.json({ error: { code: 'forbidden', message: 'No access.' } }, { status: 403 }),
      ),
    );
    renderWithProviders(<PrintEodButton className="" />, {
      user: fakeUser({ role: 'staff', branches: pasay }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'EOD report' }));
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: 'EOD report' })).toBeEnabled(),
    );
    expect(print).not.toHaveBeenCalled();
    expect(sheet()).toBeNull();
  });
});
