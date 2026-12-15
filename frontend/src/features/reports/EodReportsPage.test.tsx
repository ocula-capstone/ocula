import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { configureClient } from '@/api/client';
import { EodReportsPage } from '@/features/reports/EodReportsPage';
import { PASAY } from '@/mocks/branches';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The fake server's saved days: the last three at each branch, the day before yesterday checked by
// Sam Staff.
startFakeServer();

function renderPage() {
  const staff = fakeUser({
    id: 'u-staff',
    role: 'staff',
    fullName: 'Sam Staff',
    branches: [PASAY],
  });
  configureClient({ getAccessToken: () => `access-${staff.id}`, refresh: async () => null });
  return renderWithProviders(<EodReportsPage />, { user: staff, route: '/staff/eod-reports' });
}

describe('EodReportsPage', () => {
  it('lists the saved days with who checked each, and checks one from its report', async () => {
    renderPage();
    const days = await screen.findByRole('region', { name: /Days/ });
    expect(await within(days).findByText(/^Checked by Sam Staff/)).toBeInTheDocument();
    const unchecked = within(days).getAllByText('Not checked yet');
    expect(unchecked).toHaveLength(2);

    await userEvent.click(
      within(unchecked[0].closest('li')!).getByRole('button', { name: /^Open/ }),
    );
    const report = await screen.findByRole('dialog', { name: 'End-of-day report' });
    expect(await within(report).findByText('Not checked yet')).toBeInTheDocument();
    await userEvent.click(within(report).getByRole('button', { name: 'Checked' }));
    expect(await within(report).findByText(/^Checked by Sam Staff/)).toBeInTheDocument();
    expect(within(report).queryByRole('button', { name: 'Checked' })).toBeNull();
  });
});
