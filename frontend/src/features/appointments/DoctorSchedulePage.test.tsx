import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DoctorSchedulePage } from '@/features/appointments/DoctorSchedulePage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// "Now" is Thursday 26 Nov 2026 in Manila. The fake server names each doctor by their name.
vi.mock('@/mocks/samples', () => {
  const v = (id: string, patient: string, status: string, doctor?: string) => ({
    id,
    patient,
    branch: 'PASAY',
    day: '2026-11-26',
    time: '10:00 AM',
    service: 'Eye exam',
    doctor,
    status,
  });
  return {
    openSlots: [],
    doctors: ['Dr. Jun Bueza', 'Dr. Daisie Bueza'],
    scans: [],
    patients: [],
    agenda: [
      v('w1', 'Mine Waiting', 'Waiting', 'Dr. Jun Bueza'),
      v('a1', 'Anyone Booked', 'Booked'),
      v('o1', 'Other Waiting', 'Waiting', 'Dr. Daisie Bueza'),
    ],
  };
});

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
startFakeServer();

describe('My schedule', () => {
  it("lists the doctor's own and any-doctor visits, and starts the exam on a checked-in one", async () => {
    renderWithProviders(<DoctorSchedulePage />, {
      user: fakeUser({
        id: 'Dr. Jun Bueza',
        fullName: 'Dr. Jun Bueza',
        role: 'optometrist',
        branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
      }),
    });
    expect(await screen.findByText('Mine Waiting')).toBeInTheDocument();
    expect(screen.getByText('Anyone Booked')).toBeInTheDocument();
    expect(screen.queryByText('Other Waiting')).toBeNull();
    // Only the checked-in visit can start.
    expect(screen.getAllByRole('button', { name: /^Start exam/ })).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: /^Start exam/ }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('button', { name: /^Checked-in patient: Mine Waiting/ }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: /^Doctor: Dr. Jun Bueza/ }),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    // Whole branch adds a colleague's patient; covering it, this doctor is the one responsible.
    await userEvent.click(screen.getByRole('button', { name: 'Whole branch' }));
    expect(await screen.findByText('Other Waiting')).toBeInTheDocument();
    expect(screen.getByText('Eye exam · Dr. Daisie Bueza')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /^Start exam.*Other Waiting/ }));
    expect(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: /^Doctor: Dr. Jun Bueza/,
      }),
    ).toBeInTheDocument();
  });
});
