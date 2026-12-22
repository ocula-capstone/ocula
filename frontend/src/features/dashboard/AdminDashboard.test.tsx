import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { UndoToastHost } from '@/app/AppShell';
import { AdminDashboard } from '@/features/dashboard/AdminDashboard';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

const server = startFakeServer();
// renderPage signs in as the admin; each test after it starts as staff again, as startFakeServer set.
afterEach(() =>
  configureClient({ getAccessToken: () => 'access-u-staff', refresh: async () => null }),
);

function renderPage() {
  const admin = fakeUser({ id: 'u-admin', role: 'admin', fullName: 'Ada Admin' });
  configureClient({ getAccessToken: () => `access-${admin.id}`, refresh: async () => null });
  return renderWithProviders(
    <>
      <AdminDashboard />
      <UndoToastHost />
    </>,
    { user: admin, route: '/admin' },
  );
}

describe('AdminDashboard', () => {
  it('shows the day in numbers and links to every admin page', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/, Ada$/);
    for (const name of [
      'Collected today',
      "Today's visits",
      'Overdue recalls',
      'Low stock',
      'Unpaid balances',
    ])
      expect(screen.getByRole('group', { name })).toBeInTheDocument();
    const pages = screen.getByRole('region', { name: 'Admin pages' });
    expect(within(pages).getByRole('link', { name: 'Users' })).toHaveAttribute(
      'href',
      '/admin/users',
    );
    expect(within(pages).queryByRole('link', { name: 'Dashboard' })).toBeNull();
  });

  it('runs a nightly job now after asking, and says what it did', async () => {
    renderPage();
    const tools = screen.getByRole('region', { name: 'Tools' });
    await userEvent.click(within(tools).getByRole('button', { name: 'Mark no-shows now' }));
    const ask = await screen.findByRole('dialog', { name: 'Mark no-shows now?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Run now' }));
    expect(await screen.findByRole('status')).toHaveTextContent(/marked as no-show/);
  });

  it('shows the overdue recalls card as failed, not as zero, when the count cannot load', async () => {
    server.use(http.get('*/api/recalls', () => HttpResponse.json({}, { status: 500 })));
    renderPage();
    const card = screen.getByRole('group', { name: 'Overdue recalls' });
    expect(await within(card).findByText('—')).toBeInTheDocument();
  });

  it('shows failed cards as failed, never as made-up zeros, with Try again', async () => {
    for (const path of ['appointments', 'recalls', 'inventory', 'orders', 'reports/revenue'])
      server.use(http.get(`*/api/${path}`, () => HttpResponse.json({}, { status: 500 })));
    renderPage();
    // The five requests fail one by one (slowly on CI), redrawing the error box: wait for the
    // settled screen rather than holding an early copy of the button.
    await vi.waitFor(
      () => expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0),
      { timeout: 5000 },
    );
    for (const name of ["Today's visits", 'Low stock', 'Unpaid balances', 'Collected today'])
      await vi.waitFor(() => expect(screen.getByRole('group', { name })).toHaveTextContent('—'));
    for (const made of [/0 done/, /0 orders/, /items/]) expect(screen.queryByText(made)).toBeNull();
  });
});
