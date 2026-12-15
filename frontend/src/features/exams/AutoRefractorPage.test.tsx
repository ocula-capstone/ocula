import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { AutoRefractorPage } from '@/features/exams/AutoRefractorPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// "Now" is Thursday 26 Nov 2026 in Manila. Visits and exams come from the fake server and stay
// there for the whole file, so the tests run in order.
vi.mock('@/mocks/samples', () => {
  const v = (id: string, patient: string, status: string) => ({
    id,
    patient,
    branch: 'PASAY',
    day: '2026-11-26',
    time: '10:00 AM',
    service: 'Eye exam',
    doctor: 'Dr. Jun Bueza',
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
    patients: [],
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

const server = startFakeServer();

const startExam = async (name: string) => {
  await userEvent.click(screen.getByRole('button', { name: 'Start exam' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: /^Checked-in patient:/ }));
  await userEvent.click(await screen.findByRole('menuitemradio', { name: new RegExp(name) }));
  return dialog;
};
const type = async (dialog: HTMLElement, box: string, value: string) => {
  await userEvent.clear(within(dialog).getByLabelText(box));
  await userEvent.type(within(dialog).getByLabelText(box), value);
};

describe('Auto-refractor', () => {
  it("lists only this branch's exams", async () => {
    renderPage();
    expect(await screen.findByText('No exams yet today')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Taguig Scan' })).toBeNull();
  });

  it('offers only the checked-in visits, and needs a reading to start', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Start exam' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /^Checked-in patient:/ }));
    expect(await screen.findByRole('menuitemradio', { name: /Waiting One/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitemradio', { name: /Booked One/ })).toBeNull();
    expect(screen.queryByRole('menuitemradio', { name: /Done One/ })).toBeNull();
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Waiting One/ }));
    // The visit's own doctor is filled in; the save waits for a number.
    expect(
      within(dialog).getByRole('button', { name: /^Doctor: Dr. Jun Bueza/ }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Start exam' })).toBeDisabled();
  });

  it('shows the server’s reason for a number out of range', async () => {
    renderPage();
    const dialog = await startExam('Waiting Two');
    await type(dialog, 'Right eye (OD) Cylinder', '+1.00');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Start exam' }));
    // The reason sits under the refused box, and the line above the buttons points there.
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Check the boxes marked in red.',
    );
    const box = within(dialog).getByLabelText('Right eye (OD) Cylinder');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box.parentElement).toHaveTextContent(/-10.00 to 0.00/);
  });

  it('a slip photo alone starts the exam, and shows beside the final numbers', async () => {
    renderPage();
    const dialog = await startExam('Waiting Two');
    await userEvent.clear(within(dialog).getByLabelText('Right eye (OD) Cylinder'));
    const photo = new File(['slip'], 'slip.jpg', { type: 'image/jpeg' });
    await userEvent.upload(within(dialog).getByLabelText('Slip photo (optional)'), photo);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Start exam' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const card = (await screen.findByRole('heading', { name: 'Waiting Two' })).closest(
      'li',
    ) as HTMLElement;
    expect(within(card).getByText(/Slip photo/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: /Save final prescription/ }));
    expect(
      await screen.findByRole('img', { name: 'Machine slip for Waiting Two' }),
    ).toBeInTheDocument();

    // Reading the slip fills the empty boxes and marks them; a number typed meanwhile stays.
    const final = screen.getByRole('dialog');
    await type(final, 'Both eyes PD (mm)', '64');
    await userEvent.click(within(final).getByRole('button', { name: 'Read the slip' }));
    const box = (name: string) => within(final).getByLabelText(name);
    await vi.waitFor(() => expect(box('Right eye (OD) Cylinder')).toHaveValue('-0.50'));
    expect(box('Right eye (OD) Axis')).toHaveValue('180');
    expect(box('Right eye (OD) Cylinder').parentElement).toHaveTextContent('From slip');
    expect(box('Both eyes PD (mm)')).toHaveValue('64');
    expect(within(final).getByText(/Check the boxes marked "From slip"/)).toBeInTheDocument();
    // Changing every filled box afterwards (so none is marked any more) does not turn the note
    // into "Nothing new to fill".
    const slipBoxes = within(final)
      .getAllByText('From slip')
      .map((mark) => mark.closest('label')?.querySelector('input') as HTMLInputElement);
    for (const input of slipBoxes) {
      await userEvent.clear(input);
      await userEvent.type(input, '1');
    }
    expect(within(final).queryByText('From slip')).toBeNull();
    expect(within(final).getByText(/Check the boxes marked "From slip"/)).toBeInTheDocument();
  });

  it('says to try again later when Google is busy reading the slip', async () => {
    server.use(
      http.post('*/api/exams/:id/ocr', () =>
        HttpResponse.json({ error: { code: 'ocr_busy', message: 'Busy.' } }, { status: 503 }),
      ),
    );
    renderPage();
    const card = (await screen.findByRole('heading', { name: 'Waiting Two' })).closest(
      'li',
    ) as HTMLElement;
    await userEvent.click(within(card).getByRole('button', { name: /Save final prescription/ }));
    const final = await screen.findByRole('dialog');
    await userEvent.click(within(final).getByRole('button', { name: 'Read the slip' }));
    expect(await within(final).findByRole('alert')).toHaveTextContent(
      'Google is busy. Try again later, or type the numbers.',
    );
  });

  it("starting an exam lists it to review, and the final prescription saves the doctor's numbers", async () => {
    renderPage();
    const dialog = await startExam('Waiting One');
    await type(dialog, 'Right eye (OD) Sphere', '-1.75');
    await type(dialog, 'Left eye (OS) Sphere', '-2.00');
    // A power is tidied once the box is left: 1.5 → +1.50.
    await type(dialog, 'Right eye (OD) Add', '1.5');
    await userEvent.tab();
    expect(within(dialog).getByLabelText('Right eye (OD) Add')).toHaveValue('+1.50');
    await type(dialog, 'Both eyes PD (mm)', '62');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Start exam' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const card = (await screen.findByRole('heading', { name: 'Waiting One' })).closest(
      'li',
    ) as HTMLElement;
    expect(within(card).getByText('Needs review')).toBeInTheDocument();
    expect(within(card).getByText('Add +1.50 (OD) · — (OS) · PD 62 mm')).toBeInTheDocument();
    // A photo can still be added while the exam is under review.
    await userEvent.upload(
      within(card).getByLabelText(/Add slip photo/),
      new File(['slip'], 'slip.png', { type: 'image/png' }),
    );
    expect(await within(card).findByText(/Slip photo/)).toBeInTheDocument();
    expect(await within(card).findByLabelText(/Replace slip photo/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: /Save final prescription/ }));

    const final = await screen.findByRole('dialog');
    // The final boxes start as the exam's numbers, with the exam's doctor named.
    expect(within(final).getByLabelText('Right eye (OD) Sphere')).toHaveValue('-1.75');
    expect(within(final).getByLabelText('Right eye (OD) Add')).toHaveValue('+1.50');
    expect(within(final).getByLabelText('Both eyes PD (mm)')).toHaveValue('62');
    await type(final, 'Right eye (OD) Sphere', '-2.00');
    expect(within(final).getByText('Changed')).toBeInTheDocument();
    await userEvent.click(within(final).getByRole('button', { name: 'Save final prescription' }));

    await vi.waitFor(() => expect(within(card).getByText('Exam done')).toBeInTheDocument());
    // The card keeps the doctor's final numbers, not the machine's.
    expect(within(card).queryByText('-1.75')).toBeNull();
    expect(within(card).getAllByText('-2.00')).toHaveLength(2);
  });

  it('the next day, an exam still under review stays listed with its day', async () => {
    // Waiting Two's exam (photo test above) was never finished.
    vi.setSystemTime(new Date('2026-11-27T01:00:00Z'));
    renderPage();
    const card = (await screen.findByRole('heading', { name: 'Waiting Two' })).closest(
      'li',
    ) as HTMLElement;
    expect(within(card).getByText(/Thu, Nov 26/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Waiting One' })).toBeNull();
    vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
  });
});
