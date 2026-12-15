import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StaffBookingModal } from '@/features/appointments/StaffBookingModal';
import { PASAY, TAGUIG } from '@/mocks/branches';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

startFakeServer();

const open = (branches: (typeof PASAY)[]) =>
  renderWithProviders(<StaffBookingModal start={{ day: '2026-11-26' }} onClose={() => {}} />, {
    user: fakeUser({ role: 'staff', branches }),
  });

describe('StaffBookingModal', () => {
  it('lets someone who works at both branches pick the branch, starting on the current one', async () => {
    open([PASAY, TAGUIG]);
    expect(
      await screen.findByRole('button', { name: /^Branch: MRB Optical Clinic Pasay/ }),
    ).toBeInTheDocument();
  });

  it('shows no branch menu to staff who work at one branch', async () => {
    open([PASAY]);
    await screen.findByRole('dialog');
    expect(screen.queryByRole('button', { name: /^Branch:/ })).toBeNull();
  });
});
