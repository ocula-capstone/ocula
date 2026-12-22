import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MyAppointmentsPage } from '@/features/appointments/MyAppointmentsPage';
import { currentToast } from '@/lib/undoToast';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// Pat Patient (P-001013, the fake server's patient@ocula.test) on the fake server, with 2 upcoming
// visits: at the limit.
vi.mock('@/mocks/samples', () => {
  const v = (
    id: string,
    day: string,
    time: string,
    service: string,
    status = 'Booked',
    patientId = 'P-001013',
  ) => ({
    id,
    patient: 'Pat Patient', // the same name on both records
    patientId,
    branch: 'PASAY',
    day,
    time,
    service,
    doctor: 'Dr. Jun Test',
    status,
  });
  return {
    openSlots: [],
    recalls: [],
    doctors: ['Dr. Jun Test', 'Dr. Daisie Test'],
    patients: [
      {
        id: 'P-001013',
        name: 'Pat Patient',
        phone: null,
        lastVisit: null,
        nextRecall: null,
        branch: 'Pasay',
        balance: 0,
      },
    ],
    agenda: [
      v('a1', '2027-03-01', '9:00 AM', 'Eye exam'),
      v('a2', '2027-03-02', '9:00 AM', 'Frame fitting', 'Pending'),
      v('a3', '2027-03-03', '9:00 AM', 'Glasses pickup', 'Cancelled'),
      // Same name, another person's record: never shown.
      v('b1', '2027-03-04', '9:00 AM', 'Contact lens fitting', 'Booked', 'P-009999'),
    ],
  };
});

const server = startFakeServer('u-patient');
const pat = fakeUser({ id: 'u-patient', role: 'patient', fullName: 'Pat Patient' });
const show = () => renderWithProviders(<MyAppointmentsPage />, { user: pat });
const open = () => userEvent.click(screen.getByRole('button', { name: /Book an appointment/ }));
const cancelFrameFitting = async () => {
  await userEvent.click(
    await screen.findByRole('button', { name: 'More actions for Frame fitting' }),
  );
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Cancel visit' }));
  await userEvent.click(screen.getByRole('button', { name: 'Cancel visit' }));
  await vi.waitFor(() =>
    expect(screen.queryByText('Frame fitting', { selector: 'p' })).not.toBeInTheDocument(),
  );
};

// "Now" is Thursday 26 Nov 2026, 3:00 PM in Manila.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('My appointments', () => {
  it('lists only the patient’s own visits, Pending or Confirmed, without cancelled ones', async () => {
    show();
    expect(await screen.findByText('Eye exam', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Confirmed').className).toMatch(/bg-success-soft/);
    expect(screen.getByText('Pending')).toBeInTheDocument();
    expect(screen.queryByText('Glasses pickup', { selector: 'p' })).not.toBeInTheDocument();
    expect(screen.queryByText('Contact lens fitting', { selector: 'p' })).not.toBeInTheDocument();
  });

  it('at the limit, explains why and does not open the booking window', async () => {
    show();
    expect(await screen.findByText(/2 upcoming visits/)).toHaveAttribute('role', 'status');
    await open();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cancelling asks first, then frees a place on the server', async () => {
    show();
    await cancelFrameFitting();
    expect(screen.queryByText(/2 upcoming visits/)).not.toBeInTheDocument();
    expect(currentToast()?.message).toBe('Your visit was cancelled');
  });

  it('booking sends a request that waits as Pending; passed times cannot be picked', async () => {
    show();
    // Below the limit first.
    await cancelFrameFitting();
    await open();
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('The clinic will confirm your visit.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    // Pasay on a Thursday: Dr. Jun's 9:00 AM has passed; the evening is open.
    expect(await within(dialog).findByRole('button', { name: '9:00 AM' })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('button', { name: '5:00 PM' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    await userEvent.click(within(dialog).getByRole('button', { name: /^Book appointment/ }));
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Done' }));
    expect(await screen.findByText(/Thu, Nov 26 · 5:00 PM/)).toBeInTheDocument();
    expect(screen.getByText('Pending')).toBeInTheDocument();
  });

  it('rescheduling moves the visit to the new time instead of adding another', async () => {
    show();
    await userEvent.click(await screen.findByRole('button', { name: 'More actions for Eye exam' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Reschedule' }));
    const dialog = screen.getByRole('dialog');
    await within(dialog).findByRole('button', { name: '9:30 AM' });
    // The visit's own time is not pre-picked, so it is not flagged as taken.
    expect(within(dialog).queryByRole('alert')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: '9:30 AM' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Next' }));
    await userEvent.click(within(dialog).getByRole('button', { name: /^Save new time/ }));
    expect(
      await within(dialog).findByRole('heading', { name: 'Appointment moved' }),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(await screen.findByText(/Mon, Mar 1 · 9:30 AM/)).toBeInTheDocument();
    expect(screen.queryByText(/Mon, Mar 1 · 9:00 AM/)).not.toBeInTheDocument();
  });

  it('says it is loading while the visits come', async () => {
    server.use(http.get('*/api/me/appointments', () => delay('infinite')));
    show();
    expect(await screen.findByText('Loading your visits…')).toBeInTheDocument();
  });
});
