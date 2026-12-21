import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { RevenueReportPage } from '@/features/reports/RevenueReportPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The admin on the fake server's demo day (GET /reports/revenue).
startFakeServer('u-admin');

const branches = [
  { id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' },
  { id: 'b-taguig', code: 'TAGUIG', name: 'MRB Optical Clinic Taguig' },
];
const section = async (title: string) =>
  (await screen.findByRole('heading', { name: title })).closest('section')!;
const row = (scope: HTMLElement, label: string) =>
  within(scope).getByText(label).closest('tr')!.textContent;

describe('Revenue report (admin)', () => {
  it('shows the summary cards and every section with its totals', async () => {
    renderWithProviders(<RevenueReportPage />, {
      user: fakeUser({ role: 'admin', fullName: 'Ada Admin', branches }),
    });
    expect(await screen.findByText('End-of-day revenue report')).toBeInTheDocument();
    // The report sits under the page's own title: one h1 on the page.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      within(screen.getByRole('group', { name: 'Net sales' })).getByText('₱12,500'),
    ).toBeVisible();
    expect(
      within(screen.getByRole('group', { name: 'Unpaid balances' })).getByText('+₱2,700 today'),
    ).toBeVisible();

    const categories = await section('1. Sales by category');
    expect(row(categories, 'Frames')).toBe('Frames6₱5,400.0041.5%');
    expect(row(categories, 'Lenses')).toBe('Lenses4 pairs₱4,800.0036.9%');
    expect(row(categories, 'Net sales')).toBe('Net sales₱12,500.00');

    const items = await section('2. Sales by item');
    expect(row(items, 'Titan Lite TL-05')).toBe('Titan Lite TL-052₱1,200.00₱2,400.00');
    expect(within(items).getAllByText('Gross sales').at(-1)!.closest('tr')!.textContent).toBe(
      'Gross sales24₱13,000.00',
    );

    expect(row(await section('3. Discounts given'), 'Total · 3.8% rate')).toBe(
      'Total · 3.8% rate2₱500.00',
    );
    const collections = await section('4. Collections by payment method');
    expect(row(collections, 'Cash')).toBe('Cash5₱5,800.0059.2%');
    // Every way the server counts, salary deduction too.
    expect(row(collections, 'Salary deduction')).toContain('₱0.00');
    expect(screen.getByText('Refunds (0)')).toBeInTheDocument();
    const owed = await section('5. Unpaid patient balances');
    expect(row(owed, 'Less than 30 days')).toBe('Less than 30 days₱15,900.00');
    expect(row(owed, 'Over 90 days')).toBe('Over 90 days₱800.00');
    expect(row(owed, 'Old balances paid today')).toBe('Old balances paid today−₱1,500.00');
    expect(row(owed, 'Owed by patients at closing')).toBe('Owed by patients at closing₱21,300.00');
    expect(screen.getByText('Prepared by (staff)')).toBeInTheDocument();
    expect(screen.getByText('Reviewed by (admin)')).toBeInTheDocument();
  });

  it('switches branch, and the report number follows', async () => {
    renderWithProviders(<RevenueReportPage />, {
      user: fakeUser({ role: 'admin', branches }),
    });
    await screen.findByText(/· EOD-PASAY-/);
    await userEvent.click(screen.getByRole('button', { name: 'Taguig' }));
    expect(await screen.findByText(/· EOD-TAGUIG-/)).toBeInTheDocument();
  });

  it('lists the recent days with who checked each; one opens, and Checked records who', async () => {
    renderWithProviders(<RevenueReportPage />, {
      user: fakeUser({ id: 'u-admin', role: 'admin', fullName: 'Ada Admin', branches }),
    });
    const recent = await screen.findByRole('region', { name: /Recent days/ });
    expect(await within(recent).findByText(/^Checked by Sam Staff/)).toBeInTheDocument();
    const unchecked = within(recent).getAllByText('Not checked yet');
    await userEvent.click(unchecked[0].closest('button')!);
    expect(unchecked[0].closest('button')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(await screen.findByRole('button', { name: 'Checked' }));
    // Both on the day's bar and in the Recent days list (which reloads a moment later).
    await waitFor(() => expect(screen.getAllByText(/^Checked by Ada Admin/)).toHaveLength(2));
  });
});
