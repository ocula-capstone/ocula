import { api } from '@/api/client';
import { formatManilaTime, manilaDayKey } from '@/lib/dates';
import type { Appointment, Slot, VisitStatus } from '@/types/clinic';

// The appointments endpoints, and the one place a server appointment becomes the Appointment the
// screens draw.

type ApiStatus =
  | 'pending'
  | 'confirmed'
  | 'checked_in'
  | 'in_exam'
  | 'exam_done'
  | 'completed'
  | 'cancelled'
  | 'no_show';
export type CancelledBy = 'patient' | 'clinic' | 'other';

export interface ApiAppointment {
  id: string;
  status: ApiStatus;
  startsAt: string;
  reason: string | null;
  notes: string | null;
  cancelledBy: CancelledBy | null;
  cancelledAt: string | null;
  branch: { id: string; code: string; name: string };
  optometrist: { id: string; fullName: string } | null;
  patient: {
    id: string;
    code: string;
    fullName: string;
    phone: string | null;
    hasAccount: boolean;
  };
  lastContactedAt: string | null;
  contactedBy: { id: string; fullName: string } | null;
}

const STATUS: Record<ApiStatus, VisitStatus> = {
  pending: 'Pending',
  confirmed: 'Booked',
  checked_in: 'Waiting',
  in_exam: 'In exam',
  exam_done: 'Exam done',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
};

export const toAppointment = (a: ApiAppointment): Appointment => ({
  id: a.id,
  patient: a.patient.fullName,
  patientId: a.patient.id,
  branch: a.branch.code,
  day: manilaDayKey(a.startsAt),
  time: formatManilaTime(a.startsAt),
  // The API has no services yet: the reason the patient gave stands in for it.
  service: a.reason ?? 'Eye exam',
  doctor: a.optometrist?.fullName ?? null,
  ...(a.optometrist && { doctorId: a.optometrist.id }),
  ...(a.notes && { note: a.notes }),
  status: STATUS[a.status],
  ...(a.cancelledBy && { cancelledBy: a.cancelledBy }),
  ...(a.cancelledAt && { cancelledOn: manilaDayKey(a.cancelledAt) }),
  ...(a.patient.phone && { phone: a.patient.phone }),
  hasAccount: a.patient.hasAccount,
  ...(a.lastContactedAt && { lastContactedOn: manilaDayKey(a.lastContactedAt) }),
  ...(a.contactedBy && { contactedBy: a.contactedBy.fullName }),
});

interface AppointmentQuery {
  // "YYYY-MM-DD" days, both included (Manila); every day without them.
  from?: string;
  to?: string;
  branchId?: string;
  // Only visits still open (not completed, cancelled or no-show).
  open?: boolean;
  // Only checked-in visits (Waiting).
  waiting?: boolean;
}

const PAGE_SIZE = 100;
// shortcut: stops after 10 pages (1,000 visits) so a mistaken range cannot fetch forever; narrow
// the range or add a server-side summary if a clinic ever books more than that in one view.
const MAX_PAGES = 10;

// Every visit in the range: the server pages at 100, and a week at a busy branch can pass that.
export async function listAppointments(query: AppointmentQuery): Promise<Appointment[]> {
  const rows: ApiAppointment[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (query.from) params.set('from', query.from);
    if (query.to) params.set('to', query.to);
    if (query.branchId) params.set('branchId', query.branchId);
    if (query.open) params.set('open', 'true');
    if (query.waiting) params.set('status', 'checked_in');
    const res = await api<{ items: ApiAppointment[]; total: number }>(`/appointments?${params}`);
    rows.push(...res.items);
    if (rows.length >= res.total || res.items.length === 0) break;
  }
  return rows.map(toAppointment);
}

interface ApiSlot {
  optometrist: { id: string; fullName: string };
  startsAt: string;
  available: boolean;
}

// Every slot of every doctor scheduled at the branch that day ("YYYY-MM-DD", Manila), soonest
// first.
export const listSlots = (branchId: string, date: string) =>
  api<{ slots: ApiSlot[] }>(`/appointments/slots?${new URLSearchParams({ branchId, date })}`).then(
    (res) =>
      res.slots.map((s): Slot => ({
        startsAt: s.startsAt,
        time: formatManilaTime(s.startsAt),
        doctorId: s.optometrist.id,
        doctor: s.optometrist.fullName,
        available: s.available,
      })),
  );

export interface NewAppointment {
  patientId: string;
  branchId: string;
  startsAt: string;
  optometristId: string;
  reason: string;
}

// Staff booking is saved as confirmed (Booked); a patient's own as pending until the clinic
// confirms it, and the server books them, whatever patientId says. 409 slot_taken, patient_busy or
// (patients) too_many_upcoming; 403 booking_disabled when the branch takes no online bookings.
export const bookAppointment = (input: NewAppointment) =>
  api<ApiAppointment>('/appointments', { method: 'POST', body: input }).then(toAppointment);

// Moves a Pending or Booked visit to another time at its own branch, keeping its status. 409
// invalid_status, slot_taken or patient_busy.
export const rescheduleAppointment = (id: string, startsAt: string, optometristId: string) =>
  api<ApiAppointment>(`/appointments/${id}/reschedule`, {
    method: 'PATCH',
    body: { startsAt, optometristId },
  }).then(toAppointment);

// The signed-in patient's own visits: upcoming soonest first, then past latest first (the last 50).
export const listMyAppointments = () =>
  api<{ upcoming: ApiAppointment[]; past: ApiAppointment[] }>('/me/appointments').then((res) => ({
    upcoming: res.upcoming.map(toAppointment),
    past: res.past.map(toAppointment),
  }));

// The step buttons: each is one POST, and the server refuses a wrong step with 409 invalid_status.
// Undo no-show is the admin's (409 patient_busy when they have another visit at that time).
export type VisitAction = 'confirm' | 'check-in' | 'complete' | 'no-show' | 'undo-no-show';
export const stepAppointment = (id: string, action: VisitAction) =>
  api<ApiAppointment>(`/appointments/${id}/${action}`, { method: 'POST' }).then(toAppointment);

export const cancelAppointment = (id: string, cancelledBy: CancelledBy) =>
  api<ApiAppointment>(`/appointments/${id}/cancel`, {
    method: 'POST',
    body: { cancelledBy },
  }).then(toAppointment);

// Staff phoned the patient about this visit (the To call list): saved for every computer. 409
// invalid_status once the visit is completed, cancelled or a no-show.
export const markAppointmentContacted = (id: string) =>
  api<ApiAppointment>(`/appointments/${id}/contacted`, { method: 'POST' }).then(toAppointment);

// A walk-in (staff): the patient is here now, so there is no time to pick; the server starts the
// visit now, as confirmed (Booked). Any doctor when `optometristId` is left out; 409 slot_taken
// when the chosen doctor is busy right now.
export const bookWalkIn = (visit: {
  patientId: string;
  branchId: string;
  optometristId?: string;
  reason: string;
}) =>
  api<ApiAppointment>('/appointments', {
    method: 'POST',
    body: { ...visit, source: 'walk_in' },
  }).then(toAppointment);

// Admin: run the nightly no-show job now (it also runs every night): pending and confirmed visits
// not checked in after their branch closed become no-shows. How many, in all and per branch.
export const markNoShows = () =>
  api<{ marked: number; branches: { code: string; marked: number }[] }>(
    '/appointments/mark-no-shows',
    { method: 'POST' },
  );

// Company field work (admin and staff): a company's queue for a day, and checking a patient in on
// site (a checked-in field visit starting now). A patient with no company is linked to the site
// company on check-in. 409 already_checked_in, other_company.

export type QueueStatus = 'Registered' | 'Waiting' | 'In exam' | 'Done';

interface QueueItem {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  status: QueueStatus;
  // "9:05 AM" once checked in.
  checkedInAt: string | null;
}

type ApiQueueStatus = 'registered' | 'waiting' | 'in_exam' | 'done';
const QUEUE_STATUS: Record<ApiQueueStatus, QueueStatus> = {
  registered: 'Registered',
  waiting: 'Waiting',
  in_exam: 'In exam',
  done: 'Done',
};

interface ApiQueue {
  counts: Record<ApiQueueStatus, number>;
  items: {
    patient: { id: string; code: string; fullName: string; phone: string | null };
    queueStatus: ApiQueueStatus;
    appointment: { startsAt: string } | null;
  }[];
}

// Today's queue at a company, in the server's order (in exam, waiting, registered, done).
export const getFieldQueue = (companyId: string) =>
  api<ApiQueue>(`/field-work/queue?${new URLSearchParams({ companyId })}`).then((q) => ({
    counts: q.counts,
    items: q.items.map((i): QueueItem => ({
      id: i.patient.id,
      code: i.patient.code,
      name: i.patient.fullName,
      phone: i.patient.phone,
      status: QUEUE_STATUS[i.queueStatus],
      checkedInAt: i.appointment && formatManilaTime(i.appointment.startsAt),
    })),
  }));

export const fieldCheckIn = (input: { companyId: string; patientId: string; branchId: string }) =>
  api<unknown>('/field-work/check-in', { method: 'POST', body: input });
