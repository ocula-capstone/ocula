import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { UndoToastHost } from '@/app/AppShell';
import { AppointmentsPage } from '@/features/appointments/AppointmentsPage';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

vi.mock('@/mocks/demo', () => {
  const v = (
    id: string,
    patient: string,
    time: string,
    day = '2026-11-26',
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    patient,
    branch: 'PASAY',
    day,
    time,
    service: 'Eye exam',
    doctor: null,
    status: 'Booked',
    ...extra,
  });
  return {
    openSlots: [],
    recalls: [],
    doctors: ['Dr. Jun Test', 'Dr. Daisie Test'],
    patients: [
      {
        id: 'P-001245',
        name: 'Ana Reyes',
        phone: '0917 555 0142',
        lastVisit: '2026-10-01',
        nextRecall: null,
        branch: 'Pasay',
        balance: 0,
      },
    ],
    agenda: [
      v('a1', 'Checkin Patient', '9:00 AM'),
      v('a2', 'Undo Patient', '10:00 AM'),
      v('a3', 'Exam Patient', '11:00 AM'),
      v('a4', 'Cancel Patient', '1:00 PM'),
      v('a5', 'Noshow Patient', '2:00 PM'),
      v('a6', 'Taken Patient', '4:00 PM'),
      v('a7', 'Tomorrow Patient', '11:00 AM', '2026-11-27'),
      v('a8', 'Later Patient', '11:00 AM', '2026-11-30'),
      v('a9', 'Finished Patient', '8:00 AM', '2026-11-26', { status: 'Completed' }),
      v('b1', 'Menu Booked', '1:30 PM'),
      v('b2', 'Early Patient', '3:10 PM'),
      v('b3', 'Menu Waiting', '11:30 AM', '2026-11-26', {
        status: 'Waiting',
        note: 'JO #1038',
      }),
      v('b5', 'Menu Cancelled', '12:30 PM', '2026-11-26', {
        status: 'Cancelled',
        cancelledBy: 'patient',
        cancelledOn: '2026-11-25',
      }),
      v('b6', 'Menu Missed', '9:30 AM', '2026-11-26', { status: 'No-show', patientId: 'P-77' }),
      v('b7', 'Repeat Patient', '12:00 PM', '2026-11-26', { status: 'No-show', patientId: 'P-88' }),
      v('b8', 'Repeat Patient', '7:30 AM', '2026-11-26', { status: 'No-show', patientId: 'P-88' }),
      v('c7', 'Keepshow Patient', '2:30 PM'),
      v('c8', 'Ready Patient', '9:00 AM', '2026-11-26', { status: 'Exam done' }),
      v('c10', 'Closing Patient', '8:30 AM', '2026-11-26', {
        status: 'Exam done',
        patientId: 'P-10',
      }),
      v('c9', 'Exam Room Patient', '9:30 AM', '2026-11-26', { status: 'In exam' }),
      v('c4', 'Restore Seed', '7:00 AM', '2026-11-26', {
        status: 'Cancelled',
        cancelledBy: 'clinic',
        cancelledOn: '2026-11-24',
      }),
      v('c5', 'Recall Seed', '6:30 AM', '2026-11-26', { status: 'No-show' }),
      v('c6', 'Dialog Patient', '5:00 PM'),
      v('p1', 'Online Patient', '10:30 AM', '2026-11-26', { status: 'Pending' }),
    ],
  };
});

const server = startFakeServer();

// The page, the message the shell would show, and a stand-in for the patients screen so a jump
// there can be seen. Resolves once the server's visits are on screen.
async function renderPage(role: 'staff' | 'admin' = 'staff') {
  configureClient({ getAccessToken: () => `access-u-${role}`, refresh: async () => null });
  const view = renderWithProviders(
    <>
      <Routes>
        <Route path="/staff/appointments" element={<AppointmentsPage />} />
        <Route path="/staff/patients" element={<p>Patients screen</p>} />
      </Routes>
      <UndoToastHost />
    </>,
    {
      user: fakeUser({
        role,
        branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
      }),
      route: '/staff/appointments',
    },
  );
  await screen.findAllByRole('table');
  await screen.findByText('Checkin Patient');
  return view;
}
const row = (name: string) => screen.getByText(name).closest('[role="row"]') as HTMLElement;
const click = (name: string | RegExp, within_?: HTMLElement) =>
  userEvent.click(within(within_ ?? document.body).getByRole('button', { name }));

// "Now" is Thursday 26 Nov 2026, 3:00 PM in Manila.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('Appointments (staff)', () => {
  it('checking in marks the visit Waiting, with no Undo and no step for staff after it', async () => {
    await renderPage();
    await click(/Check in/, row('Checkin Patient'));
    await waitFor(() =>
      expect(within(row('Checkin Patient')).getByText('Waiting')).toBeInTheDocument(),
    );
    const r = row('Checkin Patient');
    expect(within(r).getByRole('link', { name: /Open records/ })).toBeInTheDocument();
    expect(within(r).queryByRole('button', { name: /Complete/ })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Checkin Patient checked in');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('Complete closes an Exam done visit: it stays on the page and offers Open records', async () => {
    await renderPage();
    const ready = row('Closing Patient');
    expect(within(ready).getByText('Exam done')).toBeInTheDocument();
    await click(/^Complete/, ready);
    await screen.findByText("Closing Patient's visit completed");
    await click('Show');
    const r = row('Closing Patient');
    expect(within(r).getByText('Completed')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Appointments' })).toBeInTheDocument();
    expect(within(r).getByRole('link', { name: /Open records/ })).toHaveAttribute(
      'href',
      '/staff/patients/P-10',
    );
  });

  it('cancelling asks why, then moves the visit under Not attending with who cancelled', async () => {
    await renderPage();
    await click('More actions for Dialog Patient');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Cancel visit' }));
    const dialog = await screen.findByRole('dialog');
    for (const reason of ['Patient asked', 'Clinic had to', 'Other']) {
      expect(within(dialog).getByRole('radio', { name: reason })).toBeInTheDocument();
    }
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Patient asked' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel visit' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(within(row('Dialog Patient')).getByText('Cancelled')).toBeInTheDocument(),
    );
    const r = row('Dialog Patient');
    expect(within(r).getByText(/Cancelled by patient, Nov 26/)).toBeInTheDocument();
    expect(within(r).getByRole('button', { name: /Rebook/ })).toBeInTheDocument();
  });

  it('the cancel dialog needs a reason before it can be confirmed, and can be backed out of', async () => {
    await renderPage();
    await click('More actions for Cancel Patient');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Cancel visit' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Cancel visit' })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep visit' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(row('Cancel Patient')).getByText('Booked')).toBeInTheDocument();
  });

  it('marking a no-show asks first, then shows No-show', async () => {
    await renderPage();
    await click('More actions for Noshow Patient');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Mark as no-show' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('Only the admin can undo it.', { exact: false }),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark as no-show' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() =>
      expect(within(row('Noshow Patient')).getByText('No-show')).toBeInTheDocument(),
    );
  });

  it('the admin undoes a no-show after asking, and the visit is Waiting', async () => {
    await renderPage('admin');
    await click('More actions for Menu Missed');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Undo no-show' }));
    const dialog = await screen.findByRole('dialog', { name: 'Undo this no-show?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Undo no-show' }));
    await waitFor(() =>
      expect(within(row('Menu Missed')).getByText('Waiting')).toBeInTheDocument(),
    );
    expect(await screen.findByText('Menu Missed is Waiting again')).toBeInTheDocument();
  });

  it('the fake server undoes only a no-show, and only for the admin', async () => {
    const undo = (id: string, user: string) =>
      fetch(`http://localhost/api/appointments/${id}/undo-no-show`, {
        method: 'POST',
        headers: { Authorization: `Bearer access-${user}` },
      });
    expect((await undo('b6', 'u-staff')).status).toBe(403);
    const booked = await undo('a1', 'u-admin');
    expect(booked.status).toBe(409);
    expect((await booked.json()).error.code).toBe('invalid_status');
    expect(await (await undo('b6', 'u-admin')).json()).toMatchObject({ status: 'checked_in' });
  });

  it('backing out of the no-show question leaves the visit Booked', async () => {
    await renderPage();
    await click('More actions for Keepshow Patient');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Mark as no-show' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Keep visit' }),
    );
    expect(within(row('Keepshow Patient')).getByText('Booked')).toBeInTheDocument();
  });
});

describe('Online bookings (Pending)', () => {
  it('wait under Needs confirming until staff press Confirm, then read Booked', async () => {
    await renderPage();
    expect(screen.getByText('Needs confirming · 1')).toBeInTheDocument();
    expect(within(row('Online Patient')).getByText('Pending')).toBeInTheDocument();
    await click(/^Confirm/, row('Online Patient'));
    await waitFor(() =>
      expect(within(row('Online Patient')).getByText('Booked')).toBeInTheDocument(),
    );
    expect(
      within(row('Online Patient')).getByRole('button', { name: /Check in/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent("Online Patient's visit confirmed");
    expect(screen.queryByText(/^Needs confirming/)).toBeNull();
  });
});

describe('Step buttons answer at once', () => {
  it('moves the row to its new status before the server has answered', async () => {
    // A server that never answers: anything on screen came from the click itself.
    server.use(http.post('*/api/appointments/:id/check-in', () => delay('infinite')));
    await renderPage();
    await click(/Check in/, row('Keepshow Patient'));
    expect(within(row('Keepshow Patient')).getByText('Waiting')).toBeInTheDocument();
  });
});

describe('When the server refuses a step', () => {
  it('says the visit changed (409) and leaves it as the server holds it', async () => {
    // Someone at the other desk already moved this visit.
    server.use(
      http.post('*/api/appointments/:id/check-in', () =>
        HttpResponse.json(
          {
            error: {
              code: 'invalid_status',
              message: 'Only pending or confirmed appointments can be checked in.',
            },
          },
          { status: 409 },
        ),
      ),
    );
    await renderPage();
    await click(/Check in/, row('Menu Booked'));
    expect(await screen.findByRole('status')).toHaveTextContent(/That visit has changed/);
    expect(within(row('Menu Booked')).getByText('Booked')).toBeInTheDocument();
  });

  it('gives the server’s own reason when the visit has not changed (the day rule)', async () => {
    const reason = 'Check-in is only possible on the day of the appointment.';
    server.use(
      http.post('*/api/appointments/:id/check-in', () =>
        HttpResponse.json({ error: { code: 'invalid_status', message: reason } }, { status: 409 }),
      ),
    );
    await renderPage();
    await click(/Check in/, row('Menu Booked'));
    expect(await screen.findByRole('status')).toHaveTextContent(reason);
  });
});

describe('When the day rolls over with the page open', () => {
  it('moves Today and Later today to the new Manila day', async () => {
    // 11:59 PM Thursday in Manila; the page's clock ticks every 30 seconds.
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-11-26T15:59:00Z'));
    await renderPage();
    expect(screen.getByRole('heading', { name: 'Thu, Nov 26 · Today' })).toBeInTheDocument();
    vi.setSystemTime(new Date('2026-11-26T16:01:00Z'));
    act(() => vi.advanceTimersByTime(30_000));
    expect(await screen.findByRole('heading', { name: 'Fri, Nov 27 · Today' })).toBeInTheDocument();
    const friday = screen.getByRole('table', { name: 'Fri, Nov 27 · Today' });
    expect(within(friday).getByText(/^Later today · \d+$/)).toBeInTheDocument();
  });
});

describe('Appointments table', () => {
  const menuItems = async (patient: string) => {
    await click(`More actions for ${patient}`);
    const items = (await screen.findAllByRole('menuitem')).map((i) => i.textContent);
    await userEvent.keyboard('{Escape}');
    return items;
  };

  it('is a table with Time, Patient, Doctor and Status column headings', async () => {
    await renderPage();
    const table = screen.getAllByRole('table')[0];
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(expect.arrayContaining(['Time', 'Patient', 'Doctor', 'Status']));
  });

  it('groups today’s visits: needs attention now, ready to complete, in exam, later today, completed, not attending', async () => {
    await renderPage();
    for (const title of [
      /^Needs attention now · \d+$/,
      /^Ready to complete · \d+$/,
      /^In exam · \d+$/,
      /^Later today · \d+$/,
      /^Completed · \d+$/,
      /^Not attending · \d+$/,
    ]) {
      expect(screen.getByText(title)).toBeInTheDocument();
    }
  });

  it('keeps Completed folded away until Show is pressed', async () => {
    await renderPage();
    expect(screen.queryByText('Finished Patient')).toBeNull();
    await click('Show');
    expect(screen.getByText('Finished Patient')).toBeInTheDocument();
    expect(within(row('Finished Patient')).getByText('Completed')).toBeInTheDocument();
    await click('Hide');
    expect(screen.queryByText('Finished Patient')).toBeNull();
  });

  it('writes the status as one plain word, with the job order under the name', async () => {
    await renderPage();
    const r = row('Menu Waiting');
    expect(within(r).getByText('Waiting').textContent).toBe('Waiting');
    expect(within(r).getByText(/^Eye exam · JO #1038$/)).toBeInTheDocument();
  });

  it('shows who cancelled and when, and offers Rebook for cancelled and missed visits', async () => {
    await renderPage();
    const cancelled = row('Menu Cancelled');
    expect(within(cancelled).getByText('Cancelled', { selector: 'span' })).toBeInTheDocument();
    expect(
      within(cancelled).getByText('Eye exam · Cancelled by patient, Nov 25'),
    ).toBeInTheDocument();
    expect(within(cancelled).getByRole('button', { name: /Rebook/ })).toBeInTheDocument();
    const missed = row('Menu Missed');
    expect(within(missed).getByText('No-show')).toBeInTheDocument();
    expect(within(missed).getByRole('button', { name: /Rebook/ })).toBeInTheDocument();
  });

  it('labels a patient with two or more no-shows, and only then', async () => {
    await renderPage();
    // Both of Repeat Patient's missed visits are on screen, so each row carries the label.
    for (const name of screen.getAllByText('Repeat Patient')) {
      expect(
        within(name.closest('[role="row"]') as HTMLElement).getByText('2 no-shows'),
      ).toBeInTheDocument();
    }
    expect(within(row('Menu Missed')).queryByText(/no-shows?$/)).toBeNull();
  });

  it('gives each status its own main action', async () => {
    await renderPage();
    expect(
      within(row('Menu Booked')).getByRole('button', { name: /Check in/ }),
    ).toBeInTheDocument();
    expect(
      within(row('Menu Waiting')).getByRole('link', { name: /Open records/ }),
    ).toBeInTheDocument();
    expect(
      within(row('Exam Room Patient')).getByRole('link', { name: /Open records/ }),
    ).toBeInTheDocument();
    expect(
      within(row('Ready Patient')).getByRole('button', { name: /^Complete/ }),
    ).toBeInTheDocument();
    await click('Show');
    expect(
      within(row('Finished Patient')).getByRole('link', { name: /Open records/ }),
    ).toBeInTheDocument();
  });

  it('rows with more to do have a "more actions" menu named for their patient', async () => {
    await renderPage();
    for (const name of ['Menu Booked', 'Menu Cancelled', 'Menu Missed']) {
      expect(screen.getByRole('button', { name: `More actions for ${name}` })).toBeInTheDocument();
    }
  });

  it('the menus offer the right choices for each status, with the risky ones last', async () => {
    await renderPage();
    expect(await menuItems('Menu Booked')).toEqual([
      'Reschedule',
      'Open patient record',
      'Mark as no-show',
      'Cancel visit',
    ]);
    expect(await menuItems('Early Patient')).toEqual([
      'Reschedule',
      'Open patient record',
      'Cancel visit',
    ]);
    // The main button already opens the records, so these rows have no ⋯ menu.
    expect(screen.queryByRole('button', { name: 'More actions for Menu Waiting' })).toBeNull();
    expect(await menuItems('Menu Cancelled')).toEqual(['Open patient record']);
    expect(await menuItems('Menu Missed')).toEqual(['Open patient record']);
    await click('Show');
    expect(screen.queryByRole('button', { name: 'More actions for Finished Patient' })).toBeNull();
    expect(
      screen.getByRole('link', { name: /Open records for Finished Patient/ }),
    ).toBeInTheDocument();
  });

  it('says how many visits there are today and how many did not happen', async () => {
    await renderPage();
    expect(
      screen.getByText(/^Showing all \d+ visits today, plus \d+ that did not happen\.$/),
    ).toBeInTheDocument();
  });
});

describe('Booking from the staff Appointments page', () => {
  it('books a found patient into a free time on the server and lists the visit', async () => {
    await renderPage();
    await click(/Book an appointment/);
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.type(dialog.getByLabelText('Search patients'), 'Ana');
    await userEvent.click(await dialog.findByRole('button', { name: /Ana Reyes/ }));
    await click('Next');
    // Pasay on a Thursday: Dr. Jun's morning, then both doctors 5:00–6:30 PM. The 9:00 AM morning
    // slot has passed (now is 3:00 PM), and there is nothing in the afternoon.
    expect(await dialog.findByRole('button', { name: '9:00 AM' })).toBeDisabled();
    expect(dialog.queryByRole('button', { name: '4:30 PM' })).toBeNull();
    await click('5:30 PM');
    await click('Next');
    await click('Book appointment');
    expect(await dialog.findByText('Appointment booked')).toBeInTheDocument();
    // Any doctor: the first free doctor by name.
    expect(dialog.getByText('Dr. Daisie Test')).toBeInTheDocument();
    await click('Done');
    expect(await screen.findByText('Ana Reyes')).toBeInTheDocument();
  });

  it('sends the desk back to the times with the server message when the time was just taken', async () => {
    server.use(
      http.post('*/api/appointments', () =>
        HttpResponse.json(
          {
            error: {
              code: 'slot_taken',
              message: 'That time is no longer free. Please choose another.',
            },
          },
          { status: 409 },
        ),
      ),
    );
    await renderPage();
    await click(/Book an appointment/);
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.type(dialog.getByLabelText('Search patients'), 'Ana');
    await userEvent.click(await dialog.findByRole('button', { name: /Ana Reyes/ }));
    await click('Next');
    await userEvent.click(await dialog.findByRole('button', { name: '6:00 PM' }));
    await click('Next');
    await click('Book appointment');
    expect(await dialog.findByRole('alert')).toHaveTextContent('That time is no longer free.');
    expect(dialog.getByRole('heading', { name: 'Date and time' })).toBeInTheDocument();
  });

  it('reschedules a booked visit to a free time on the server, keeping its patient', async () => {
    await renderPage();
    await click('More actions for Menu Booked');
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Reschedule' }));
    const dialog = within(screen.getByRole('dialog'));
    await click('6:00 PM');
    await click('Next');
    expect(dialog.getByText('Menu Booked')).toBeInTheDocument();
    await click('Save new time');
    expect(await dialog.findByText('Appointment moved')).toBeInTheDocument();
    await click('Done');
    await waitFor(() =>
      expect(within(row('Menu Booked')).getByText('6:00 PM')).toBeInTheDocument(),
    );
  });
});

describe('Date filter on the staff Appointments page', () => {
  const openDate = () => userEvent.click(screen.getByRole('button', { name: /^Date/ }));
  const inPicker = () => within(screen.getByRole('dialog'));

  it('opens with nothing picked, listing the next 7 days, and offers only the calendar', async () => {
    await renderPage();
    expect(screen.getByText('Later Patient')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Date\s*Select/ })).toBeInTheDocument();
    await openDate();
    // Day, Week and Month already cover today, this week and this month: no quick choices here.
    expect(inPicker().queryByRole('group', { name: 'Quick choices' })).toBeNull();
    for (const name of ['Today', 'Tomorrow', 'This week', 'Next 7 days', 'This month']) {
      expect(inPicker().queryByRole('button', { name })).toBeNull();
    }
  });

  it('a day picked on the calendar lists just that day', async () => {
    await renderPage();
    await openDate();
    await userEvent.click(inPicker().getByRole('button', { name: /November 30/ }));
    await waitFor(() => expect(screen.queryByText('Checkin Patient')).not.toBeInTheDocument());
    expect(screen.getByText('Later Patient')).toBeInTheDocument();
    expect(screen.queryByText('Tomorrow Patient')).not.toBeInTheDocument();
  });

  it('Go to today shows today on the Day view', async () => {
    await renderPage();
    await openDate();
    await userEvent.click(inPicker().getByRole('button', { name: 'Go to today' }));
    await waitFor(() => expect(screen.queryByText('Tomorrow Patient')).not.toBeInTheDocument());
    expect(screen.getByText('Checkin Patient')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Day' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('Clear all appears once the date is changed, and empties the Date filter', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
    await openDate();
    await userEvent.click(inPicker().getByRole('button', { name: /November 30/ }));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('Checkin Patient')).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(await screen.findByText('Checkin Patient')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Date\s*Select/ })).toBeInTheDocument();
  });
});

describe('Appointments search and filter card', () => {
  const search = () => screen.getByRole('searchbox', { name: 'Search appointments' });
  const count = (pattern: RegExp) =>
    screen.getByText((_, el) => el?.tagName === 'P' && pattern.test(el.textContent ?? ''));

  it('has a search box above the labelled filters Date, Doctor and Status, and no "Filters" heading', async () => {
    await renderPage();
    expect(search()).toBeInTheDocument();
    for (const label of ['Date', 'Doctor', 'Status']) {
      expect(screen.getByText(label, { selector: 'span' })).toBeInTheDocument();
    }
    expect(screen.getByRole('group', { name: 'Range' })).toBeInTheDocument();
    expect(screen.queryByText('Filters')).toBeNull();
  });

  it('searching narrows the list by patient, and the count says how many of all', async () => {
    await renderPage();
    expect(count(/^Showing \d+ of \d+ visits/)).toBeInTheDocument();
    await userEvent.type(search(), 'noshow');
    expect(screen.getByText('Noshow Patient')).toBeInTheDocument();
    expect(screen.queryByText('Checkin Patient')).toBeNull();
    expect(count(/^Showing 1 of \d+ visits/)).toBeInTheDocument();
  });

  it('Clear all shows for a search too, and clears it', async () => {
    await renderPage();
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
    await userEvent.type(search(), 'noshow');
    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(search()).toHaveValue('');
    expect(screen.getByText('Checkin Patient')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull();
  });
});

describe('Appointments loading and errors', () => {
  const render = () =>
    renderWithProviders(<AppointmentsPage />, {
      user: fakeUser({
        role: 'staff',
        branches: [{ id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' }],
      }),
    });

  it('says it is loading while the visits come', async () => {
    server.use(http.get('*/api/appointments', () => delay('infinite')));
    render();
    expect(await screen.findByText('Loading visits…')).toBeInTheDocument();
  });

  it('a failed load shows the error, never an empty day', async () => {
    server.use(http.get('*/api/appointments', () => HttpResponse.json({}, { status: 500 })));
    render();
    await userEvent.click(screen.getByRole('button', { name: 'Day' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(/No visits/)).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    // The count says it failed, never "Showing 0 of 0 visits".
    expect(screen.getByText(/^Showing/)).toHaveTextContent(/^Showing —/);
  });
});
