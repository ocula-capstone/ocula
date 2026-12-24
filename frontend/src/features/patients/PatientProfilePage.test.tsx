import { act, screen, within } from '@testing-library/react';
import { focusManager } from '@tanstack/react-query';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { configureClient } from '@/api/client';
import { PatientProfilePage } from '@/features/patients/PatientProfilePage';
import { PASAY, TAGUIG } from '@/mocks/users';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';

// "Now" is Thursday 26 Nov 2026 in Manila. Ana has a final exam today (so a current prescription)
// and a draft, a visit next week, a cancelled one later, a past one and an open recall.
vi.mock('@/mocks/demo', () => ({
  receipts: [
    {
      id: 'OR-7',
      patient: 'Ana Reyes',
      items: 'Frame and lenses',
      amount: 3000,
      status: 'Partial',
      ageDays: 3,
    },
  ],
  stock: [],
  myExams: [],
  patients: [
    {
      id: 'uuid-1',
      code: 'P-000001',
      name: 'Ana Reyes',
      phone: '+639175550001',
      lastVisit: '2026-10-01',
      nextRecall: '2027-10-01',
      branch: 'MRB Optical Clinic Pasay',
      balance: 0,
      visits: 2,
    },
  ],
  scans: [
    {
      id: 's1',
      patient: 'Ana Reyes',
      branch: 'PASAY',
      time: '9:00 AM',
      od: ['-1.25', '-0.50', '90'],
      os: ['-1.00', '', ''],
      status: 'Exam done',
    },
    {
      id: 's2',
      patient: 'Ana Reyes',
      branch: 'PASAY',
      time: '10:00 AM',
      od: ['-1.50', '', ''],
      os: ['-1.25', '', ''],
      status: 'Needs review',
    },
  ],
  agenda: [
    {
      id: 'v1',
      patient: 'Ana Reyes',
      patientId: 'uuid-1',
      branch: 'PASAY',
      day: '2026-12-03',
      time: '5:00 PM',
      service: 'Eye exam',
      doctor: 'Dr. Jun Bueza',
      status: 'Booked',
    },
    {
      id: 'v2',
      patient: 'Ana Reyes',
      patientId: 'uuid-1',
      branch: 'TAGUIG',
      day: '2026-10-01',
      time: '10:00 AM',
      service: 'Eye exam',
      doctor: 'Dr. Daisie Bueza',
      status: 'Completed',
    },
    {
      id: 'v3',
      patient: 'Ana Reyes',
      patientId: 'uuid-1',
      branch: 'PASAY',
      day: '2026-12-20',
      time: '9:00 AM',
      service: 'Eye exam',
      doctor: 'Dr. Jun Bueza',
      status: 'Cancelled',
    },
  ],
  recalls: [
    {
      id: 'r1',
      patientId: 'uuid-1',
      patient: 'Ana Reyes',
      phone: null,
      hasAccount: false,
      reason: 'Annual eye exam',
      dueDate: '2026-12-01',
      daysOverdue: -5,
      state: 'pending',
      lastContactedOn: null,
    },
  ],
  doctors: ['Dr. Jun Bueza', 'Dr. Daisie Bueza'],
  openSlots: [],
}));

vi.useFakeTimers({ toFake: ['Date'] });
vi.setSystemTime(new Date('2026-11-26T07:00:00Z'));
const server = startFakeServer();

// Signs in as staff, the doctor or the admin (the fake server reads the role from the token), then opens the
// record.
const SIGNED_IN = {
  staff: fakeUser({ id: 'u-staff', role: 'staff' }),
  optometrist: fakeUser({
    id: 'u-doctor',
    role: 'optometrist',
    fullName: 'Dr. Jun Bueza',
    branches: [PASAY],
  }),
  admin: fakeUser({ id: 'u-admin', role: 'admin' }),
  taguigDoctor: fakeUser({ id: 'u-doctor', role: 'optometrist', branches: [TAGUIG] }),
};
const open = (id: string, role: keyof typeof SIGNED_IN = 'staff') => {
  const user = SIGNED_IN[role];
  configureClient({ getAccessToken: () => `access-${user.id}`, refresh: async () => null });
  return renderWithProviders(
    <Routes>
      <Route path="/staff/patients/:id" element={<PatientProfilePage />} />
    </Routes>,
    { route: `/staff/patients/${id}`, user },
  );
};
const heading = () => screen.findByRole('heading', { name: 'Ana Reyes' });
const section = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) });

describe('Patient record', () => {
  it('prints the record for staff and the admin (a privacy access request), not for doctors', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    for (const role of ['staff', 'admin'] as const) {
      const { unmount } = open('uuid-1', role);
      await heading();
      await userEvent.click(screen.getByRole('button', { name: 'Print record' }));
      unmount();
    }
    expect(print).toHaveBeenCalledTimes(2);
    open('uuid-1', 'optometrist');
    await heading();
    expect(screen.queryByRole('button', { name: 'Print record' })).toBeNull();
  });

  it("shows the patient's prescriptions, exams, visits, orders and recall", async () => {
    open('uuid-1');
    expect(await screen.findByRole('heading', { name: 'Ana Reyes' })).toBeInTheDocument();
    expect(within(section('Prescriptions')).getByText('Current')).toBeInTheDocument();
    expect(within(section('Exams')).getByText('Exam done')).toBeInTheDocument();
    const visits = section('Visits');
    expect(within(visits).getByText('Dec 3, 5:00 PM')).toBeInTheDocument();
    expect(within(visits).getByText('Eye exam · Dr. Daisie Bueza · Taguig')).toBeInTheDocument();
    // A later visit stays under Upcoming even when cancelled, soonest first.
    const upcoming = within(visits).getByRole('heading', { name: 'Upcoming' })
      .nextElementSibling as HTMLElement;
    expect(
      within(upcoming)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringContaining('Dec 3, 5:00 PM'),
      expect.stringContaining('Dec 20, 9:00 AM'),
    ]);
    expect(within(section('Orders')).getByText(/^OR-7 ·/)).toBeInTheDocument();
    expect(
      within(section('Checkup recalls')).getByText('Annual eye exam · due Tue, Dec 1'),
    ).toBeInTheDocument();
  });

  it('opens an order to take a payment, and starts a new order for the patient', async () => {
    open('uuid-1');
    await heading();
    await userEvent.click(within(section('Orders')).getByRole('button', { name: 'Open OR-7' }));
    const bill = await screen.findByRole('dialog', { name: 'OR-7' });
    expect(within(bill).getByRole('button', { name: 'Record payment' })).toBeInTheDocument();
    await userEvent.click(within(bill).getByRole('button', { name: 'Close' }));

    await userEvent.click(within(section('Orders')).getByRole('button', { name: 'New order' }));
    // The patient is already chosen: it opens on the frame and lenses.
    const order = await screen.findByRole('dialog', { name: 'New order' });
    expect(within(order).getByLabelText('Frame model')).toBeInTheDocument();
  });

  it('hides orders from doctors (the server sends none)', async () => {
    open('uuid-1', 'optometrist');
    await heading();
    expect(screen.queryByRole('region', { name: /^Orders/ })).toBeNull();
  });

  it('lets a doctor finish a draft exam, and gives them none of the desk actions', async () => {
    open('uuid-1', 'optometrist');
    await heading();
    expect(screen.queryByRole('button', { name: 'Book appointment' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    await userEvent.click(within(section('Exams')).getByRole('button', { name: 'Finish exam' }));
    expect(screen.getByRole('dialog', { name: 'Final prescription' })).toBeInTheDocument();
  });

  it('gives a doctor and the admin Edit on final exams and prescriptions, and staff none', async () => {
    for (const role of ['optometrist', 'admin'] as const) {
      const { unmount } = open('uuid-1', role);
      await heading();
      expect(
        within(section('Prescriptions')).getByRole('button', { name: /^Edit prescription/ }),
      ).toBeInTheDocument();
      // The draft is still being worked on: only the final exam is corrected.
      expect(within(section('Exams')).getAllByRole('button', { name: /^Edit exam/ })).toHaveLength(
        1,
      );
      unmount();
    }
    open('uuid-1');
    await heading();
    expect(screen.queryByRole('button', { name: /^Edit (exam|prescription)/ })).toBeNull();
  });

  it("gives no Edit to a doctor who does not work at the exam's branch", async () => {
    open('uuid-1', 'taguigDoctor');
    await heading();
    expect(screen.queryByRole('button', { name: /^Edit (exam|prescription)/ })).toBeNull();
  });

  it('a corrected prescription sends only what changed, and the record shows it', async () => {
    const sent: unknown[] = [];
    server.events.on('request:start', async ({ request }) => {
      if (request.method === 'PATCH') sent.push(await request.clone().json());
    });
    open('uuid-1', 'optometrist');
    await heading();
    await userEvent.click(
      within(section('Prescriptions')).getByRole('button', { name: /^Edit prescription/ }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Edit prescription' });
    const sphere = within(dialog).getByLabelText('Right eye (OD) Sphere');
    expect(sphere).toHaveValue('-1.25');
    await userEvent.clear(sphere);
    await userEvent.type(sphere, '-1.50');
    await userEvent.selectOptions(within(dialog).getByLabelText('For'), 'Contact lenses');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await within(section('Prescriptions')).findByText(/Contact lenses/)).toBeInTheDocument();
    expect(within(section('Prescriptions')).queryByText('-1.25')).toBeNull();
    server.events.removeAllListeners();
    expect(sent).toEqual([{ odSphere: -1.5, type: 'contact_lens' }]);
  });

  it("corrects a prescription's notes and the doctor named on it", async () => {
    const sent: unknown[] = [];
    server.events.on('request:start', async ({ request }) => {
      if (request.method === 'PATCH') sent.push(await request.clone().json());
    });
    open('uuid-1', 'optometrist');
    await heading();
    await userEvent.click(
      within(section('Prescriptions')).getByRole('button', { name: /^Edit prescription/ }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Edit prescription' });
    await userEvent.type(within(dialog).getByLabelText('Notes'), 'Wear for reading');
    await userEvent.click(within(dialog).getByRole('button', { name: /^Prescribed by:/ }));
    await userEvent.click(await screen.findByRole('menuitemradio', { name: 'Dr. Daisie Bueza' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    const record = section('Prescriptions');
    expect(await within(record).findByText('Wear for reading')).toBeInTheDocument();
    expect(within(record).getByText(/^Dr. Daisie Bueza/)).toBeInTheDocument();
    server.events.removeAllListeners();
    expect(sent).toEqual([{ notes: 'Wear for reading', prescribedById: 'Dr. Daisie Bueza' }]);
  });

  it("corrects a final exam's visual acuity and diagnosis", async () => {
    const sent: unknown[] = [];
    server.events.on('request:start', async ({ request }) => {
      if (request.method === 'PATCH') sent.push(await request.clone().json());
    });
    open('uuid-1', 'admin');
    await heading();
    await userEvent.click(within(section('Exams')).getByRole('button', { name: /^Edit exam/ }));
    const dialog = screen.getByRole('dialog', { name: 'Edit exam' });
    await userEvent.type(within(dialog).getByLabelText('Right eye (OD) VA'), '20/40');
    await userEvent.type(within(dialog).getByLabelText('Diagnosis'), 'Myopia');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    server.events.removeAllListeners();
    expect(sent).toEqual([{ odVa: '20/40', diagnosis: 'Myopia' }]);
  });

  it('keeps Save changes off until something differs from what was saved', async () => {
    open('uuid-1', 'optometrist');
    await heading();
    await userEvent.click(
      within(section('Prescriptions')).getByRole('button', { name: /^Edit prescription/ }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Edit prescription' });
    const save = within(dialog).getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();
    const pd = within(dialog).getByLabelText('Both eyes PD (mm)');
    await userEvent.type(pd, '62');
    expect(save).toBeEnabled();
    await userEvent.clear(pd);
    expect(save).toBeDisabled();
  });

  it('a final exam correction the server refuses shows its reason under the box', async () => {
    open('uuid-1', 'admin');
    await heading();
    await userEvent.click(within(section('Exams')).getByRole('button', { name: /^Edit exam/ }));
    const dialog = screen.getByRole('dialog', { name: 'Edit exam' });
    await userEvent.clear(within(dialog).getByLabelText('Left eye (OS) Sphere'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Check the boxes marked in red.',
    );
    const box = within(dialog).getByLabelText('Left eye (OS) Sphere');
    expect(box).toHaveAttribute('aria-invalid', 'true');
    expect(box.parentElement).toHaveTextContent('Enter the sphere for the left eye (OS).');
  });

  it('saves edited details and shows them on the record', async () => {
    open('uuid-1');
    await heading();
    await userEvent.click(within(section('Details')).getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog', { name: 'Edit details' });
    await userEvent.type(within(dialog).getByLabelText('Occupation'), 'Teacher');
    await userEvent.clear(within(dialog).getByLabelText('Mobile number'));
    await userEvent.type(within(dialog).getByLabelText('Mobile number'), '12345');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    // Checked before sending: the message sits under its box.
    expect(within(dialog).getByText(/Enter a valid mobile number/)).toBeInTheDocument();
    await userEvent.clear(within(dialog).getByLabelText('Mobile number'));
    await userEvent.type(within(dialog).getByLabelText('Mobile number'), '0917 555 0009');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const details = section('Details');
    expect(await within(details).findByText('Teacher')).toBeInTheDocument();
    expect(within(details).getByText('0917 555 0009')).toBeInTheDocument();
  });

  it('says a phone already registered under the Mobile number box', async () => {
    server.use(
      http.post('*/api/patients/:id/portal-access', () =>
        HttpResponse.json(
          { error: { code: 'phone_taken', message: 'Mobile number is already registered' } },
          { status: 409 },
        ),
      ),
    );
    open('uuid-1');
    await heading();
    await userEvent.click(screen.getByRole('button', { name: 'Give app login' }));
    const dialog = screen.getByRole('dialog', { name: 'Give app login' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create login' }));
    await vi.waitFor(() =>
      expect(within(dialog).getByLabelText('Mobile number')).toHaveAccessibleDescription(
        'Another account already uses this mobile number',
      ),
    );
  });

  it('gives a login once, showing the one-time password, then offers Reset password', async () => {
    open('uuid-1');
    await heading();
    await userEvent.click(screen.getByRole('button', { name: 'Give app login' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create login' }));
    const done = await screen.findByRole('dialog', { name: 'Login created' });
    expect(within(done).getByText(/^Temp-/)).toBeInTheDocument();
    await userEvent.click(within(done).getByRole('button', { name: 'Done' }));

    await userEvent.click(await screen.findByRole('button', { name: 'Reset password' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Reset password?' })).getByRole('button', {
        name: 'Reset password',
      }),
    );
    const reset = await screen.findByRole('dialog', { name: 'Password reset' });
    expect(within(reset).getByText(/^Temp-/)).toBeInTheDocument();
  });

  it('the admin looks after the file and its login, but does not book or bill', async () => {
    open('uuid-1', 'admin');
    await heading();
    // The admin gives Ana a login, then a new one-time password.
    await userEvent.click(screen.getByRole('button', { name: 'Give app login' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create login' }));
    const done = await screen.findByRole('dialog', { name: 'Login created' });
    await userEvent.click(within(done).getByRole('button', { name: 'Done' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Reset password' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Reset password?' })).getByRole('button', {
        name: 'Reset password',
      }),
    );
    const reset = await screen.findByRole('dialog', { name: 'Password reset' });
    expect(within(reset).getByText(/^Temp-/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Book appointment' })).toBeNull();
  });

  it('works the open recall from the record, as on the Recalls page', async () => {
    open('uuid-1');
    await heading();
    await userEvent.click(
      within(section('Checkup recalls')).getByRole('button', {
        name: 'Mark called, Ana Reyes',
      }),
    );
    expect(
      await within(section('Checkup recalls')).findByText(/Called Thu, Nov 26/),
    ).toBeInTheDocument();
  });

  it('asks for the record once, not again when the window regains focus (each read is logged)', async () => {
    let reads = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/history')) reads += 1;
    });
    open('uuid-1');
    await heading();
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await new Promise((r) => setTimeout(r, 50));
    focusManager.setFocused(undefined);
    server.events.removeAllListeners();
    expect(reads).toBe(1);
  });

  it('says so when the patient does not exist', async () => {
    open('nobody');
    expect(await screen.findByText('Patient not found.')).toBeInTheDocument();
  });
});
