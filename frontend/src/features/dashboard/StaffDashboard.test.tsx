import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { StaffDashboard } from '@/features/dashboard/StaffDashboard';
import { AutoRefractorPage } from '@/features/exams/AutoRefractorPage';
import { PASAY } from '@/mocks/users';
import { jobOrders } from '@/mocks/demo';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// Test-only rows, in the order the comp shows them. The numbers below follow from these.
vi.mock('@/mocks/demo', () => {
  const rc = (
    id: string,
    patient: string,
    reason: string,
    dueDate: string,
    daysOverdue: number,
    phone: string,
  ) => ({
    id,
    patientId: id,
    patient,
    phone,
    hasAccount: false,
    reason,
    dueDate,
    daysOverdue,
    state: 'pending',
    lastContactedOn: null,
  });
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
  const today = { day, branch: 'PASAY', doctor: null };
  return {
    // Every row is today: the queue is built from the live appointments, not a fixed list.
    agenda: [
      {
        ...today,
        id: 'v1',
        time: '9:00 AM',
        patient: 'Done One',
        service: 'Eye exam',
        status: 'Completed',
      },
      {
        ...today,
        id: 'v2',
        time: '10:00 AM',
        patient: 'Done Two',
        service: 'Eye exam',
        status: 'Completed',
      },
      {
        ...today,
        id: 'v3',
        time: '5:45 PM',
        patient: 'Jose Dela Cruz',
        service: 'Eye exam · new patient',
        status: 'Exam done',
      },
      {
        ...today,
        id: 'v4',
        time: '6:00 PM',
        patient: 'Maria Bautista',
        service: 'Frame fitting · JO #1038',
        status: 'Waiting',
      },
      {
        ...today,
        id: 'v5',
        time: '6:30 PM',
        patient: 'Ana Reyes',
        service: 'Contact lens follow-up',
        status: 'Booked',
      },
      {
        ...today,
        id: 'v6',
        time: '7:00 PM',
        patient: 'Paolo Garcia',
        service: 'Annual eye exam',
        status: 'Booked',
      },
    ],
    openSlots: [],
    // Due dates against "now" (26 Nov 2026): two overdue, one today, one later.
    recalls: [
      rc('r1', 'Miguel Santos', 'Annual exam', '2026-11-05', 21, '09171234567'),
      rc('r2', 'Old Overdue', 'Follow-up', '2026-11-12', 14, '09170000001'),
      rc('r3', 'Liza Mendoza', 'Contact lens check', '2026-11-26', 0, '09179876543'),
      rc('r4', 'Later Person', 'Check', '2026-12-01', -5, '09170000002'),
    ],
    // Each recall's patient lives at Pasay (the fake server files a recall under its patient's
    // branch).
    // Each patient lives at Pasay: the fake server files recalls, orders and job orders by the
    // patient's branch.
    patients: [
      ...['r1', 'r2', 'r3', 'r4'],
      ...['R1', 'R2', 'R3', 'Carlo Lim', 'Grace Tan', 'Half Payer', 'Paid Person'],
    ].map((id) => ({ id, name: id, branch: 'MRB Optical Clinic Pasay' })),
    jobOrders: [
      { id: 'JO-1042', patient: 'Carlo Lim', item: 'Lenses', stage: 'In lab' },
      { id: 'JO-1050', patient: 'R1', item: 'Frame', stage: 'Ready' },
      { id: 'JO-1051', patient: 'R2', item: 'Frame', stage: 'Ready' },
      { id: 'JO-1052', patient: 'R3', item: 'Frame', stage: 'Ready' },
    ],
    receipts: [
      {
        id: 'OR-1',
        patient: 'Grace Tan',
        items: 'Frames',
        amount: 3200,
        status: 'Unpaid',
        ageDays: 5,
      },
      {
        id: 'OR-2',
        patient: 'Half Payer',
        items: 'Lenses',
        amount: 3250,
        status: 'Partial',
        ageDays: 2,
      },
      {
        id: 'OR-3',
        patient: 'Paid Person',
        items: 'Exam',
        amount: 800,
        status: 'Paid',
        ageDays: 9,
      },
    ],
    // For the exams screen the New menu's Start exam opens.
    scans: [],
    stock: [{ sku: 'FR-1', item: 'Metal frame, black', category: 'Frames', qty: 4, min: 8 }],
  };
});

// Today's visits come from the fake server, like the real one.
const server = startFakeServer();

function renderPage() {
  return renderWithProviders(<StaffDashboard />, {
    user: fakeUser({ role: 'staff', fullName: 'Sam Staff', branches: [PASAY] }),
    route: '/staff',
  });
}
// Resolves once today's visits from the server are on screen.
async function renderWithVisits() {
  const view = renderPage();
  await screen.findByText('Ana Reyes');
  return view;
}

describe('StaffDashboard header', () => {
  it('greets by first name with the date and when the branch closes', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /^Good (morning|afternoon|evening), Sam$/,
    );
    expect(await screen.findByText(/Clinic open until 6:30 PM/)).toBeInTheDocument();
  });

  it('Add walk-in opens the walk-in window', async () => {
    renderPage();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add walk-in' }));
    expect(await screen.findByRole('dialog', { name: 'Add walk-in' })).toBeInTheDocument();
  });

  it.each([
    ['New patient', 'New patient'],
    ['Book an appointment', 'Book an appointment'],
    ['New bill', 'New order'],
    ['New job order', 'New order'],
  ])('New menu: %s opens the %s window on the dashboard', async (choice, window) => {
    renderPage();
    await userEvent.setup().click(screen.getByRole('button', { name: /^New/ }));
    await userEvent.setup().click(await screen.findByRole('menuitem', { name: choice }));
    expect(await screen.findByRole('dialog', { name: window })).toBeInTheDocument();
  });

  it('New menu: a double click on a choice leaves its window open', async () => {
    renderPage();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /^New/ }));
    await user.dblClick(await screen.findByRole('menuitem', { name: 'New patient' }));
    const dialog = await screen.findByRole('dialog', { name: 'New patient' });
    // In a browser the second click lands on the dimmed page that just opened under the pointer.
    const backdrop = document.querySelector('[role="presentation"]')!;
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'])
      fireEvent(backdrop, new MouseEvent(type, { bubbles: true, detail: 2 }));
    await new Promise((r) => setTimeout(r, 50));
    expect(dialog).toBeInTheDocument();
    // A single click outside still closes it.
    await user.click(backdrop);
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
  });

  it('New menu: Start exam opens the Start exam window on the exams screen', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/staff" element={<StaffDashboard />} />
        <Route
          path="/staff/auto-refractor"
          element={
            <>
              <AutoRefractorPage />
              <HistoryNote />
            </>
          }
        />
      </Routes>,
      { user: fakeUser({ role: 'staff', branches: [PASAY] }), route: '/staff' },
    );
    await userEvent.setup().click(screen.getByRole('button', { name: /^New/ }));
    await userEvent.setup().click(await screen.findByRole('menuitem', { name: 'Start exam' }));
    expect(await screen.findByRole('dialog', { name: 'Start exam' })).toBeInTheDocument();
    // Used once: a reload of the exams page must not open the window again.
    await waitFor(() => expect(screen.getByTestId('history-note')).toHaveTextContent('none'));
    // The window hides the page behind it from the accessibility tree.
    expect(screen.getByRole('heading', { name: 'Eye exams', hidden: true })).toBeInTheDocument();
  });
});

// What the page's history entry carries (a reload replays it).
function HistoryNote() {
  const { state } = useLocation();
  return <p data-testid="history-note">{state == null ? 'none' : JSON.stringify(state)}</p>;
}

describe('StaffDashboard stat cards', () => {
  it('each card carries an icon beside its label', () => {
    renderPage();
    for (const name of [
      "Today's visits",
      'Overdue recalls',
      'Ready for pickup',
      'Unpaid balances',
    ]) {
      expect(screen.getByRole('group', { name }).querySelector('svg')).not.toBeNull();
    }
  });

  it("today's visits: total, done and left, and who is next", async () => {
    await renderWithVisits();
    const card = screen.getByRole('group', { name: "Today's visits" });
    expect(within(card).getByText('6')).toBeInTheDocument();
    expect(within(card).getByText('2 done · 4 left')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Next: 6:30 PM · Ana Reyes' })).toHaveAttribute(
      'href',
      '/staff/appointments',
    );
  });

  it('overdue recalls: the amber card with the due-today count and the call list', async () => {
    renderPage();
    const card = screen.getByRole('group', { name: 'Overdue recalls' });
    expect(await within(card).findByText('2')).toBeInTheDocument();
    expect(within(card).getByText('+1 due today')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /Call list ready/ })).toHaveAttribute(
      'href',
      '/staff/recalls',
    );
    expect(card).toHaveClass('bg-warning-soft');
  });

  it('ready for pickup: how many job orders are ready', async () => {
    renderPage();
    const card = screen.getByRole('group', { name: 'Ready for pickup' });
    expect(await within(card).findByText('3')).toBeInTheDocument();
    expect(within(card).getByText('job orders')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'View ready orders' })).toHaveAttribute(
      'href',
      '/staff/recalls',
    );
  });

  it('ready for pickup: says "job order" for exactly one', async () => {
    const removed = jobOrders.splice(2, 2);
    try {
      renderPage();
      const card = screen.getByRole('group', { name: 'Ready for pickup' });
      expect(await within(card).findByText('job order')).toBeInTheDocument();
    } finally {
      jobOrders.push(...removed);
    }
  });

  it('unpaid balances: what is still owed (unpaid, and the rest of part-paid), how many, and how old', async () => {
    renderPage();
    const card = screen.getByRole('group', { name: 'Unpaid balances' });
    // 3,200 unpaid + half of 3,250 still owed.
    expect(await within(card).findByText('₱4,825')).toBeInTheDocument();
    expect(within(card).getByText('2 invoices · oldest 5 days')).toBeInTheDocument();
  });

  it('shows no revenue anywhere', () => {
    renderPage();
    expect(document.body.textContent).not.toMatch(/revenue/i);
  });
});

describe("StaffDashboard today's queue", () => {
  it('counts the people who have arrived and are waiting', async () => {
    await renderWithVisits();
    expect(screen.getByRole('heading', { name: /Today's queue/ })).toHaveTextContent('1 waiting');
  });

  it('gives each status its own next step', async () => {
    await renderWithVisits();
    const queue = screen.getByRole('region', { name: /Today's queue/ });
    const rowFor = (name: string) => within(queue).getByText(name).closest('li') as HTMLElement;
    expect(within(rowFor('Jose Dela Cruz')).getByText('Exam done')).toBeInTheDocument();
    expect(
      within(rowFor('Jose Dela Cruz')).getByRole('button', { name: /Complete/ }),
    ).toBeInTheDocument();
    // Waiting visits move on by themselves, so they have no button.
    expect(within(rowFor('Maria Bautista')).getByText('Waiting')).toBeInTheDocument();
    expect(within(rowFor('Maria Bautista')).queryByRole('button')).toBeNull();
    expect(within(rowFor('Ana Reyes')).getByText('Booked')).toBeInTheDocument();
    expect(
      within(rowFor('Ana Reyes')).getByRole('button', { name: /Check in/ }),
    ).toBeInTheDocument();
  });

  it('Check in on the queue really checks the patient in', async () => {
    await renderWithVisits();
    const queue = screen.getByRole('region', { name: /Today's queue/ });
    const row = () => within(queue).getByText('Paolo Garcia').closest('li') as HTMLElement;
    await userEvent.setup().click(within(row()).getByRole('button', { name: /Check in/ }));
    await waitFor(() => expect(within(row()).getByText('Waiting')).toBeInTheDocument());
  });

  it('Upcoming hides finished visits and All shows them', async () => {
    await renderWithVisits();
    const queue = screen.getByRole('region', { name: /Today's queue/ });
    expect(within(queue).queryByText('Done One')).toBeNull();
    await userEvent.setup().click(within(queue).getByRole('button', { name: 'All' }));
    expect(within(queue).getByText('Done One')).toBeInTheDocument();
    expect(within(queue).getByRole('button', { name: 'All' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('links to all appointments', () => {
    renderPage();
    expect(screen.getByRole('link', { name: /View all appointments/ })).toHaveAttribute(
      'href',
      '/staff/appointments',
    );
  });
});

describe('StaffDashboard side panels', () => {
  it('needs attention lists low stock and unpaid balances', async () => {
    renderPage();
    const panel = screen.getByRole('region', { name: 'Needs attention' });
    expect(await within(panel).findByText('Low stock: Metal frame, black')).toBeInTheDocument();
    expect(await within(panel).findByText('Unpaid balance · Grace Tan')).toBeInTheDocument();
    expect(within(panel).getByText('4 left')).toBeInTheDocument();
    expect(within(panel).getByText('₱3,200 · 5 days')).toBeInTheDocument();
  });

  it('recalls to call: overdue and due today only, each with a call button', async () => {
    renderPage();
    const panel = screen.getByRole('region', { name: 'Recalls to call' });
    expect(await within(panel).findByText('Miguel Santos')).toBeInTheDocument();
    expect(within(panel).getByText('Annual exam · 3 weeks overdue')).toBeInTheDocument();
    expect(within(panel).getByText('Liza Mendoza')).toBeInTheDocument();
    expect(within(panel).queryByText('Later Person')).toBeNull();
    expect(within(panel).getByRole('link', { name: 'Call Miguel Santos' })).toHaveAttribute(
      'href',
      'tel:09171234567',
    );
    expect(within(panel).getByRole('link', { name: 'View all' })).toHaveAttribute(
      'href',
      '/staff/recalls',
    );
  });
});

describe('StaffDashboard loading and errors', () => {
  const lists = ['appointments', 'recalls', 'inventory', 'orders', 'job-orders'];
  // Counts the cards would make up from an empty list.
  const madeUp = [/0 done/, 'Nothing booked next', /0 waiting/, /due today/, /0 invoices/];

  it('says the panels are loading, with no numbers yet', async () => {
    for (const path of lists) server.use(http.get(`*/api/${path}`, () => delay('infinite')));
    renderPage();
    expect(await screen.findAllByText('Loading…')).toHaveLength(3);
    expect(
      within(screen.getByRole('group', { name: "Today's visits" })).getByText('…'),
    ).toBeVisible();
    for (const made of madeUp) {
      expect(screen.queryByText(made)).toBeNull();
    }
  });

  it('a failed panel shows the error with Try again, never "nothing here"', async () => {
    for (const path of lists) {
      server.use(http.get(`*/api/${path}`, () => HttpResponse.json({}, { status: 500 })));
    }
    renderPage();
    for (const name of [/Today's queue/, 'Needs attention', 'Recalls to call']) {
      const panel = screen.getByRole('region', { name });
      expect(await within(panel).findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    }
    expect(screen.queryByText('No visits today')).toBeNull();
    expect(screen.queryByText('Nothing needs attention')).toBeNull();
    expect(screen.queryByText('No recalls to call')).toBeNull();
    for (const made of madeUp) {
      expect(screen.queryByText(made)).toBeNull();
    }
    expect(
      within(screen.getByRole('group', { name: 'Unpaid balances' })).getByText('—'),
    ).toBeVisible();
    // The cards with no panel below (overdue count, glasses ready) get their own Try again.
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(4);
  });
});
