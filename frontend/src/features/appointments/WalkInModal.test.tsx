import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { listAppointments } from '@/api/appointments';
import { WalkInModal } from '@/features/appointments/WalkInModal';
import { manilaToday } from '@/lib/dates';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// One patient on file at Pasay; no visits yet. The fake server keeps what the tests book.
vi.mock('@/mocks/samples', () => ({
  agenda: [],
  recalls: [],
  doctors: ['Dr. Jun Bueza', 'Dr. Daisie Bueza'],
  patients: [
    {
      id: 'P-001001',
      code: 'P-001001',
      name: 'Rosa Cruz',
      phone: '+639170000001',
      lastVisit: null,
      nextRecall: null,
      branch: 'MRB Optical Clinic Pasay',
      balance: 0,
      visits: 0,
    },
  ],
}));
startFakeServer();

const pasay = [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }];
const open = (onClose = vi.fn()) => {
  renderWithProviders(<WalkInModal onClose={onClose} />, {
    user: fakeUser({ role: 'staff', branches: pasay }),
  });
  return { onClose, dialog: screen.getByRole('dialog', { name: 'Add walk-in' }) };
};
const today = () =>
  listAppointments({ from: manilaToday(), to: manilaToday(), branchId: 'b-pasay' });

describe('Add walk-in', () => {
  it('asks for the patient before checking anyone in', async () => {
    const { dialog, onClose } = open();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Check in' }));
    expect(within(dialog).getByText('Choose the patient, or add a new one.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('checks an existing patient in now: Waiting in today’s list, for what they came for', async () => {
    const { dialog, onClose } = open();
    await userEvent.type(within(dialog).getByLabelText('Search patients'), 'Rosa');
    await userEvent.click(await within(dialog).findByRole('button', { name: /Rosa Cruz/ }));
    await userEvent.selectOptions(within(dialog).getByLabelText('Reason'), 'Glasses pickup');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Check in' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(await today()).toEqual([
      expect.objectContaining({
        patient: 'Rosa Cruz',
        status: 'Waiting',
        service: 'Glasses pickup',
      }),
    ]);
  });

  it('opens a new file for someone not on file, then checks them in', async () => {
    const { dialog, onClose } = open();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Not on file? Add a new patient' }),
    );
    const form = await screen.findByRole('dialog', { name: 'New patient' });
    await userEvent.type(within(form).getByLabelText('Full name'), 'Lara Diaz');
    await userEvent.type(within(form).getByLabelText('Birth date'), '1990-05-14');
    await userEvent.click(within(form).getByRole('button', { name: 'Create patient' }));
    // Back in the walk-in window, with the new patient picked.
    expect(await within(dialog).findByText('Lara Diaz')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Check in' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect((await today()).map((v) => [v.patient, v.status])).toContainEqual([
      'Lara Diaz',
      'Waiting',
    ]);
  });
});
