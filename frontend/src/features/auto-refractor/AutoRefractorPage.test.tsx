import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AutoRefractorPage } from '@/features/auto-refractor/AutoRefractorPage';
import { fakeUser, renderWithProviders } from '@/test/render';

// "Now" is Thursday 26 Nov 2026 in Manila. Each visit is used by one test only: the visits and
// scans live in memory for the whole file.
vi.mock('@/mocks/samples', () => {
  const v = (id: string, patient: string, status: string) => ({
    id,
    patient,
    branch: 'PASAY',
    day: '2026-11-26',
    time: '10:00 AM',
    service: 'Eye exam',
    doctor: null,
    status,
  });
  return {
    openSlots: [],
    doctors: ['Dr. Jun Bueza', 'Dr. Daisie Bueza'],
    // Taken at the other branch: never listed while working in Pasay.
    scans: [
      {
        id: 't1',
        patient: 'Taguig Scan',
        branch: 'TAGUIG',
        time: '9:00 AM',
        od: ['-1.00', '0.00', '0'],
        os: ['-1.00', '0.00', '0'],
        status: 'Exam done',
      },
    ],
    sampleReading: { od: ['-1.75', '-0.50', '180'], os: ['-2.00', '-0.75', '175'] },
    agenda: [
      v('w1', 'Waiting One', 'Waiting'),
      v('w2', 'Waiting Two', 'Waiting'),
      v('b1', 'Booked One', 'Booked'),
      v('d1', 'Done One', 'Exam done'),
    ],
  };
});

const renderPage = () =>
  renderWithProviders(<AutoRefractorPage />, {
    user: fakeUser({
      role: 'staff',
      branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
    }),
  });

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));

const pickVisit = async (name: string) => {
  await userEvent.click(screen.getByRole('button', { name: /^Waiting visit:/ }));
  await userEvent.click(await screen.findByRole('menuitemradio', { name: new RegExp(name) }));
};

describe('Auto-refractor demo triggers', () => {
  it('is labelled Demo only, and opening the screen changes no visit', () => {
    renderPage();
    expect(screen.getByRole('region', { name: /Demo only/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add sample reading' })).toBeDisabled();
  });

  it("lists only this branch's scans", () => {
    renderPage();
    expect(screen.queryByRole('heading', { name: 'Taguig Scan' })).toBeNull();
  });

  it('lists only the visits that are waiting', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: /^Waiting visit:/ }));
    expect(await screen.findByRole('menuitemradio', { name: /Waiting One/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitemradio', { name: /Booked One/ })).toBeNull();
    expect(screen.queryByRole('menuitemradio', { name: /Done One/ })).toBeNull();
  });

  it('a first reading starts the exam, then the final prescription finishes it', async () => {
    const { useAppointments } = await import('@/features/appointments/store');
    const { renderHook } = await import('@testing-library/react');
    const status = renderHook(() => useAppointments());
    const of = (id: string) => status.result.current.visits.find((x) => x.id === id)!.status;

    renderPage();
    await pickVisit('Waiting One');
    await userEvent.click(screen.getByRole('button', { name: 'Add sample reading' }));
    expect(of('w1')).toBe('In exam');
    expect(of('w2')).toBe('Waiting'); // other visits stay where they are

    const card = screen.getByRole('heading', { name: 'Waiting One' }).closest('li') as HTMLElement;
    expect(within(card).getByText('Needs review')).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: /Save final prescription/ }));

    const dialog = await screen.findByRole('dialog');
    // The final fields start as the machine's numbers, and the save waits for a doctor.
    expect(within(dialog).getByLabelText('Right eye (OD) Sphere')).toHaveValue('-1.75');
    expect(within(dialog).getByRole('button', { name: 'Save final prescription' })).toBeDisabled();
    await userEvent.clear(within(dialog).getByLabelText('Right eye (OD) Sphere'));
    await userEvent.type(within(dialog).getByLabelText('Right eye (OD) Sphere'), '-2.00');
    expect(within(dialog).getByText('Changed')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: /^Prescribed by:/ }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Dr. Jun Bueza' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save final prescription' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(of('w1')).toBe('Exam done');
    expect(within(card).getByText('Exam done')).toBeInTheDocument();
    // The card keeps the doctor's final numbers, not the machine's.
    expect(within(card).queryByText('-1.75')).toBeNull();
    expect(within(card).getAllByText('-2.00')).toHaveLength(2);
  });
});
