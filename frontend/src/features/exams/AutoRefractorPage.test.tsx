import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, delay, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLocation } from 'react-router';
import { configureClient } from '@/api/client';
import { AutoRefractorPage } from '@/features/exams/AutoRefractorPage';
import { PASAY } from '@/mocks/users';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';
import { currentToast } from '@/lib/undoToast';

// "Now" is Thursday 26 Nov 2026 in Manila. Visits and exams come from the fake server.
vi.mock('@/mocks/demo', () => {
  const v = (id: string, patient: string, status: string, doctor = 'Dr. Jun Bueza') => ({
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
    myExams: [],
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
      {
        id: 'done',
        patient: 'Done Exam',
        branch: 'PASAY',
        time: '8:30 AM',
        od: ['-1.25', '0.00', '0'],
        os: ['-1.00', '0.00', '0'],
        status: 'Exam done',
      },
      // A draft with no visit (an outside walk-up).
      {
        id: 'loose',
        patient: 'Loose Draft',
        branch: 'PASAY',
        time: '8:00 AM',
        od: ['', '', ''],
        os: ['', '', ''],
        status: 'Needs review',
      },
    ],
    patients: [],
    agenda: [
      v('w1', 'Waiting One', 'Waiting'),
      v('w2', 'Waiting Two', 'Waiting'),
      // Booked for any doctor: Start exam fills in the first listed one.
      v('w3', 'Waiting Three', 'Waiting', ''),
      v('b1', 'Booked One', 'Booked'),
      v('d1', 'Done One', 'Exam done'),
      // A no-show the admin undid: checked in on an earlier day.
      { ...v('e1', 'Earlier Waiting', 'Waiting'), day: '2026-11-24' },
      // Missed, then booked again at the same time: the no-show cannot be undone.
      { ...v('n1', 'Busy Patient', 'No-show'), patientId: 'P-busy' },
      { ...v('n2', 'Busy Patient', 'Booked'), patientId: 'P-busy' },
    ],
  };
});

const renderPage = (role: 'staff' | 'optometrist' = 'staff') =>
  renderWithProviders(<AutoRefractorPage />, {
    user: fakeUser({
      role,
      branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
    }),
  });

vi.useFakeTimers({ toFake: ['Date'] });
const today = () => vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
today();
afterEach(today);

const server = startFakeServer();

// Step 1 of Start exam (the patient, the doctor), then Start exam: the same window takes the readings.
const startExam = async (name: string) => {
  await userEvent.click(screen.getByRole('button', { name: 'Start exam' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: /^Checked-in patient:/ }));
  await userEvent.click(await screen.findByRole('menuitemradio', { name: new RegExp(name) }));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Start exam' }));
  return screen.findByRole('dialog', { name: 'Exam readings' });
};
// Starts Waiting Two's exam and reads a slip photo into its boxes (the fake server reads it).
const startWithSlip = async () => {
  const dialog = await startExam('Waiting Two');
  await userEvent.upload(
    within(dialog).getByLabelText('Slip photo'),
    new File(['slip'], 'slip.jpg', { type: 'image/jpeg' }),
  );
  await vi.waitFor(() =>
    expect(within(dialog).getByLabelText('Right eye (OD) Cylinder')).toHaveValue('-0.50'),
  );
  return dialog;
};
const type = async (dialog: HTMLElement, box: string, value: string) => {
  await userEvent.clear(within(dialog).getByLabelText(box));
  await userEvent.type(within(dialog).getByLabelText(box), value);
};
const cardOf = async (name: string) =>
  (await screen.findByRole('heading', { name })).closest('li') as HTMLElement;

describe('Auto-refractor', () => {
  it("lists only this branch's exams", async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Loose Draft' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Taguig Scan' })).toBeNull();
  });

  it('offers only the checked-in visits, and starts with just the patient and doctor', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Start exam' }));
    const dialog = await screen.findByRole('dialog');
    // No boxes yet: they come once the exam is started.
    expect(within(dialog).queryByLabelText('Right eye (OD) Sphere')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: /^Checked-in patient:/ }));
    expect(await screen.findByRole('menuitemradio', { name: /Waiting One/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitemradio', { name: /Booked One/ })).toBeNull();
    expect(screen.queryByRole('menuitemradio', { name: /Done One/ })).toBeNull();
    // An earlier day's checked-in visit is offered too, with its day.
    expect(
      screen.getByRole('menuitemradio', { name: 'Earlier Waiting, Tue, Nov 24, 10:00 AM' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitemradio', { name: /Waiting One/ }));
    // The visit's own doctor is filled in, and that is all Start exam needs.
    expect(
      within(dialog).getByRole('button', { name: /^Doctor: Dr. Jun Bueza/ }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Start exam' })).toBeEnabled();
    // A visit with no doctor of its own starts with the first listed doctor.
    await userEvent.click(within(dialog).getByRole('button', { name: /^Checked-in patient:/ }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: /Waiting Three/ }));
    expect(
      within(dialog).getByRole('button', { name: /^Doctor: Dr. Jun Bueza/ }),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Start exam' })).toBeEnabled();
  });

  it('shows the server’s reason for a number out of range', async () => {
    renderPage();
    const dialog = await startExam('Waiting Two');
    expect(within(dialog).getByRole('button', { name: 'Save readings' })).toBeDisabled();
    await type(dialog, 'Right eye (OD) Cylinder', '+10.25');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save readings' }));
    // The reason sits under the refused box, and the line above the buttons points there.
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Check the boxes marked in red.',
    );
    const box = within(dialog).getByLabelText('Right eye (OD) Cylinder');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box.parentElement).toHaveTextContent(/-10.00 to \+10.00/);
  });

  it('the slip photo is read at once and fills the empty boxes; a number typed stays', async () => {
    renderPage();
    const dialog = await startExam('Waiting Two');
    await type(dialog, 'Both eyes PD (mm)', '64');
    const photo = new File(['slip'], 'slip.jpg', { type: 'image/jpeg' });
    await userEvent.upload(within(dialog).getByLabelText('Slip photo'), photo);
    const box = (name: string) => within(dialog).getByLabelText(name);
    await vi.waitFor(() => expect(box('Right eye (OD) Cylinder')).toHaveValue('-0.50'));
    expect(box('Right eye (OD) Axis')).toHaveValue('180');
    expect(box('Right eye (OD) Cylinder').parentElement).toHaveTextContent('From slip');
    expect(box('Both eyes PD (mm)')).toHaveValue('64');
    expect(within(dialog).getByText(/Check the boxes marked "From slip"/)).toBeInTheDocument();
    // Changing every filled box afterwards (so none is marked any more) does not turn the note
    // into "Nothing new to fill".
    const slipBoxes = within(dialog)
      .getAllByText('From slip')
      .map((mark) => mark.closest('label')?.querySelector('input') as HTMLInputElement);
    for (const input of slipBoxes) {
      await userEvent.clear(input);
      await userEvent.type(input, '1');
    }
    expect(within(dialog).queryByText('From slip')).toBeNull();
    expect(within(dialog).getByText(/Check the boxes marked "From slip"/)).toBeInTheDocument();

    // The photo shows beside the final numbers.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    const card = await cardOf('Waiting Two');
    expect(within(card).getByText(/Slip photo/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: /Save final prescription/ }));
    expect(
      await screen.findByRole('img', { name: 'Machine slip for Waiting Two' }),
    ).toBeInTheDocument();
  });

  it('says to try again later when Google is busy reading the slip', async () => {
    renderPage();
    await userEvent.click(within(await startWithSlip()).getByRole('button', { name: 'Cancel' }));
    server.use(
      http.post('*/api/exams/:id/ocr', () =>
        HttpResponse.json({ error: { code: 'ocr_busy', message: 'Busy.' } }, { status: 503 }),
      ),
    );
    const card = await cardOf('Waiting Two');
    await userEvent.click(within(card).getByRole('button', { name: /Save final prescription/ }));
    const final = await screen.findByRole('dialog');
    await userEvent.click(within(final).getByRole('button', { name: 'Read the slip' }));
    expect(await within(final).findByRole('alert')).toHaveTextContent(
      'Google is busy. Try again later, or type the numbers.',
    );
  });

  it('a failed slip read says the photo is saved, and Read the slip tries again', async () => {
    renderPage();
    const dialog = await startWithSlip();
    server.use(
      http.post('*/api/exams/:id/ocr', () =>
        HttpResponse.json({ error: { code: 'ocr_busy', message: 'Busy.' } }, { status: 503 }),
      ),
    );
    await userEvent.upload(
      within(dialog).getByLabelText('Slip photo'),
      new File(['slip'], 'slip.jpg', { type: 'image/jpeg' }),
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Google is busy. Try again later, or type the numbers. The photo is saved.',
    );
    // Google answers the second time: no new photo needed.
    server.resetHandlers();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Read the slip' }));
    // The retry reads it: the error gives way to the reading's note (the boxes were already full).
    expect(await within(dialog).findByText(/Nothing new to fill/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).toBeNull();
  });

  it("the readings typed are saved, and the final prescription saves the doctor's numbers", async () => {
    renderPage();
    const dialog = await startExam('Waiting One');
    await type(dialog, 'Right eye (OD) Sphere', '-1.75');
    await type(dialog, 'Left eye (OS) Sphere', '-2.00');
    // A power is tidied once the box is left: 1.5 → +1.50.
    await type(dialog, 'Right eye (OD) Add', '1.5');
    await userEvent.tab();
    expect(within(dialog).getByLabelText('Right eye (OD) Add')).toHaveValue('+1.50');
    await type(dialog, 'Both eyes PD (mm)', '62');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save readings' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const card = await cardOf('Waiting One');
    expect(within(card).getByText('Needs review')).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(within(card).getByText('Add +1.50 (OD) · — (OS) · PD 62 mm')).toBeInTheDocument(),
    );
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

  it('a plus cylinder is saved as typed', async () => {
    const sent: Record<string, unknown>[] = [];
    server.events.on('request:start', async ({ request }) => {
      if (request.method === 'PATCH') sent.push(await request.clone().json());
    });
    renderPage();
    const dialog = await startExam('Waiting One');
    await type(dialog, 'Right eye (OD) Sphere', '-1.75');
    await type(dialog, 'Right eye (OD) Cylinder', '+2.00');
    await type(dialog, 'Right eye (OD) Axis', '120');
    expect(within(dialog).queryByText(/minus form/)).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save readings' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    server.events.removeAllListeners();
    expect(sent.at(-1)).toMatchObject({ odSphere: -1.75, odCylinder: 2, odAxis: 120 });
  });

  it('the next day, an exam still under review stays listed with its day', async () => {
    const { unmount } = renderPage();
    await userEvent.click(
      within(await startExam('Waiting Two')).getByRole('button', { name: 'Cancel' }),
    );
    unmount();
    vi.setSystemTime(new Date('2026-11-27T01:00:00Z'));
    renderPage();
    const card = await cardOf('Waiting Two');
    expect(within(card).getByText(/Thu, Nov 26/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Waiting One' })).toBeNull();
  });

  it('deletes a visit’s draft after asking, and the visit is Waiting again', async () => {
    renderPage();
    await userEvent.click(
      within(await startExam('Waiting Two')).getByRole('button', { name: 'Cancel' }),
    );
    const card = await cardOf('Waiting Two');
    await userEvent.click(within(card).getByRole('button', { name: /Delete draft/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete this draft exam?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete draft' }));
    await vi.waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Waiting Two' })).toBeNull(),
    );
    // Checked in again: a new exam can be started for the visit.
    await startExam('Waiting Two');
  });

  it('a double-click on Delete draft sends one delete and says it worked', async () => {
    let deletes = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'DELETE') deletes += 1;
    });
    renderPage();
    const card = await cardOf('Loose Draft');
    await userEvent.click(within(card).getByRole('button', { name: /Delete draft/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete this draft exam?' });
    // No pause between the two clicks, as a real double-click lands before the page re-renders.
    await userEvent
      .setup({ delay: null })
      .dblClick(within(confirm).getByRole('button', { name: 'Delete draft' }));
    await vi.waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Loose Draft' })).toBeNull(),
    );
    server.events.removeAllListeners();
    expect(deletes).toBe(1);
    expect(currentToast()?.message).toBe('Draft exam deleted for Loose Draft');
  });

  it('the fake server refuses to delete a final exam (409 exam_final), as the server does', async () => {
    const res = await fetch('http://localhost/api/exams/t1', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer access-u-staff' },
    });
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('exam_final');
  });

  it('a doctor corrects a finished exam from its card; staff get no Edit', async () => {
    renderPage();
    expect(
      within(await cardOf('Done Exam')).queryByRole('button', { name: /Edit exam/ }),
    ).toBeNull();
    cleanup();
    configureClient({ getAccessToken: () => 'access-u-doctor', refresh: async () => null });
    renderPage('optometrist');
    await userEvent.click(
      within(await cardOf('Done Exam')).getByRole('button', { name: /Edit exam/ }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Edit exam' });
    await type(dialog, 'Right eye (OD) Sphere', '-1.50');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await within(await cardOf('Done Exam')).findByText('-1.50')).toBeInTheDocument();
    configureClient({ getAccessToken: () => 'access-u-staff', refresh: async () => null });
  });

  it('the fake server lets only a doctor or the admin correct a final exam or prescription', async () => {
    const patch = (path: string, user: string, body: object) =>
      fetch(`http://localhost/api/${path}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer access-${user}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    const staffExam = await patch('exams/t1', 'u-staff', { pd: 62 });
    expect(staffExam.status).toBe(409);
    expect((await staffExam.json()).error.code).toBe('exam_final');
    expect((await patch('prescriptions/rx-t1', 'u-staff', { pd: 62 })).status).toBe(403);
    // The admin corrects the exam; its prescription keeps the numbers it was issued with.
    expect((await patch('exams/t1', 'u-admin', { odSphere: -2 })).status).toBe(200);
    const rx = await patch('prescriptions/rx-t1', 'u-doctor', { pd: 62 });
    expect(await rx.json()).toMatchObject({ odSphere: -1, pd: 62 });
    const draft = await patch('exams/loose', 'u-admin', { pd: 62 });
    expect((await draft.json()).error.code).toBe('forbidden');
  });

  it('the fake server checks and logs corrections as the server does', async () => {
    const send = (method: string, path: string, user: string, body?: object) =>
      fetch(`http://localhost/api/${path}`, {
        method,
        headers: { Authorization: `Bearer access-${user}`, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
      });
    const log = async () =>
      (await (await send('GET', 'audit-logs?pageSize=100', 'u-admin')).json()).items;
    // An outside prescription is corrected by any doctor.
    const outside = await (
      await send('POST', 'prescriptions', 'u-staff', {
        patientId: 'p-1',
        type: 'spectacles',
        odSphere: -1,
        osSphere: -1,
      })
    ).json();
    expect(
      (await send('PATCH', `prescriptions/${outside.id}`, 'u-doctor', { pd: 60 })).status,
    ).toBe(200);
    // A cylinder needs its axis.
    const axis = await send('PATCH', 'exams/t1', 'u-admin', { odCylinder: -0.5, odAxis: null });
    expect((await axis.json()).error.fields).toEqual({
      odAxis: 'Enter the axis (1–180) for this cylinder.',
    });
    // Nothing changed: no entry.
    const before = (await log()).length;
    await send('PATCH', 'exams/t1', 'u-admin', { odSphere: -1 });
    expect((await log()).length).toBe(before);
    await send('PATCH', 'exams/t1', 'u-admin', { odSphere: -2 });
    expect((await log())[0]).toMatchObject({
      action: 'exam.update',
      entity: 'eye_exam',
      data: { odSphere: { from: -1, to: -2 } },
    });
  });

  it('the fake server will not undo a no-show when the patient has another visit then', async () => {
    const res = await fetch('http://localhost/api/appointments/n1/undo-no-show', {
      method: 'POST',
      headers: { Authorization: 'Bearer access-u-admin' },
    });
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('patient_busy');
  });

  it("shows a failed drafts list with Try again, even with today's exams on screen", async () => {
    server.use(
      http.get('*/api/exams', ({ request }) =>
        new URL(request.url).searchParams.get('status') === 'draft'
          ? HttpResponse.json({}, { status: 500 })
          : undefined,
      ),
    );
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Loose Draft' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('clears the Start exam hand-off but keeps the query string', async () => {
    renderWithProviders(
      <>
        <AutoRefractorPage />
        <Where />
      </>,
      {
        user: fakeUser({ role: 'staff', branches: [PASAY] }),
        route: { pathname: '/staff/auto-refractor', search: '?tab=x', state: { starting: true } },
      },
    );
    expect(await screen.findByRole('dialog', { name: 'Start exam' })).toBeInTheDocument();
    await vi.waitFor(() =>
      expect(screen.getByTestId('where')).toHaveTextContent('/staff/auto-refractor?tab=x none'),
    );
  });

  it('says it is loading while the exams come', async () => {
    server.use(http.get('*/api/exams', () => delay('infinite')));
    renderPage();
    expect(await screen.findByText('Loading exams…')).toBeInTheDocument();
  });
});

// Where the page is, and what its history entry carries (a reload replays it).
function Where() {
  const { pathname, search, state } = useLocation();
  return <p data-testid="where">{`${pathname}${search} ${state == null ? 'none' : 'state'}`}</p>;
}
