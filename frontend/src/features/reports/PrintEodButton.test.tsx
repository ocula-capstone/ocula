import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { PrintEodButton } from '@/features/reports/PrintEodButton';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// The demo day on the fake server (GET /reports/revenue), for the staff signed in there.
const server = startFakeServer();
const print = vi.fn();
vi.stubGlobal('print', print);

const pasay = [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }];
const renderButton = () =>
  renderWithProviders(<PrintEodButton className="" />, {
    user: fakeUser({ role: 'staff', branches: pasay }),
  });

describe('EOD report button', () => {
  it("previews today's revenue report, prints only when asked, and closes", async () => {
    renderButton();
    await userEvent.click(screen.getByRole('button', { name: 'EOD report' }));
    const dialog = await screen.findByRole('dialog', { name: 'End-of-day report' });
    expect(await within(dialog).findByText('End-of-day revenue report')).toBeInTheDocument();
    expect(within(dialog).getByText(/^MRB Optical Clinic Pasay · EOD-PASAY-/)).toBeInTheDocument();
    expect(print).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Print or save PDF' }));
    expect(print).toHaveBeenCalledOnce();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says why when the report cannot be loaded, with a way to try again', async () => {
    server.use(
      http.get('*/api/reports/revenue', () =>
        HttpResponse.json({ error: { code: 'not_found', message: 'Not found.' } }, { status: 404 }),
      ),
    );
    renderButton();
    await userEvent.click(screen.getByRole('button', { name: 'EOD report' }));
    expect(await screen.findByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});
