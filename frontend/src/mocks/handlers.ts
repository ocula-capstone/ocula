import { delay, HttpResponse, http } from 'msw';
import { users, addRegisteredUser, saveUsers, toApiUser, type MockUser } from '@/mocks/users';
import { isBirthDate, manilaToday } from '@/lib/dates';
import { matchesSearch } from '@/lib/search';
import { daysSince } from '@/features/patients/format';
import { patients } from '@/mocks/samples';
import { formatPhone, normalizePhone } from '@/lib/phone';
import { readSavedList, writeSavedList } from '@/mocks/storage';
import { branches } from '@/mocks/branches';
import { to24 } from '@/features/appointments/days';
import { agenda } from '@/mocks/samples';
import type { Appointment, VisitStatus } from '@/types/clinic';

// Helpers shared by every mock handler file.

// A short fake network delay in the browser; none in tests, so they stay fast.
export const wait = () =>
  import.meta.env.MODE === 'test' ? Promise.resolve() : delay(300 + Math.random() * 300);

export const error = (
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
) => HttpResponse.json({ error: { code, message, ...(fields && { fields }) } }, { status });

const validation = (fields: Record<string, string>) =>
  error(422, 'validation_failed', 'Validation failed', fields);

// Each check maps a field to its error message, or false when the field is fine.
// Returns the 422 response when any check failed, otherwise null.
export function validate(checks: Record<string, string | false>) {
  const fields = Object.fromEntries(Object.entries(checks).filter(([, message]) => message));
  return Object.keys(fields).length ? validation(fields as Record<string, string>) : null;
}

const passwordTooShort = (password: string) => password.length < 8 && 'Use at least 8 characters';

export const unauthorized = () => error(401, 'unauthorized', 'Missing or invalid access token');

// The signed-in user for a request, read from its "Authorization: Bearer access-<id>" header.
// A token sent without the Bearer prefix is rejected, as the real server does.
export function authedUser(request: Request) {
  const header = request.headers.get('Authorization') ?? '';
  if (!header.startsWith('Bearer ')) return undefined;
  const token = header.slice('Bearer '.length);
  return users.find((u) => `access-${u.id}` === token);
}

export const body = async (request: Request) =>
  ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

// refresh token -> user id; one-time use, rotated on every refresh.
// Kept in localStorage so a page reload does not forget issued tokens (the real API stores them).
const TOKENS_KEY = 'ocula.mock.refreshTokens';
const isTokenEntry = (entry: unknown): entry is [string, string] =>
  Array.isArray(entry) &&
  entry.length === 2 &&
  typeof entry[0] === 'string' &&
  typeof entry[1] === 'string';
const refreshTokens = new Map<string, string>(readSavedList(TOKENS_KEY).filter(isTokenEntry));
const saveTokens = () => writeSavedList(TOKENS_KEY, [...refreshTokens]);

function issueTokens(user: MockUser) {
  const refreshToken = `refresh-${user.id}-${crypto.randomUUID()}`;
  refreshTokens.set(refreshToken, user.id);
  saveTokens();
  return { accessToken: `access-${user.id}`, refreshToken, expiresIn: 900 };
}

// What login and register return: fresh tokens plus the user.
const authResponse = (user: MockUser) => ({ ...issueTokens(user), user: toApiUser(user) });

export const authHandlers = [
  http.post('*/api/auth/login', async ({ request }) => {
    await wait();
    const b = await body(request);
    // An email or a mobile number, as in the real API.
    const identifier = str(b.identifier).toLowerCase();
    const phone = normalizePhone(identifier);
    const password = str(b.password);
    const invalid = validate({
      identifier: !identifier && 'Enter your email or mobile number',
      password: !password && 'Password is required',
    });
    if (invalid) return invalid;

    const user = users.find(
      (u) => (u.email === identifier || (phone && u.phone === phone)) && u.password === password,
    );
    if (!user) {
      return error(401, 'invalid_credentials', 'Incorrect email, mobile number or password');
    }
    return HttpResponse.json(authResponse(user));
  }),

  http.post('*/api/auth/refresh', async ({ request }) => {
    await wait();
    const b = await body(request);
    const token = str(b.refreshToken);
    const userId = refreshTokens.get(token);
    const user = users.find((u) => u.id === userId);
    if (!user) return error(401, 'invalid_refresh_token', 'Invalid refresh token');
    refreshTokens.delete(token);
    // issueTokens saves the token list, so no saveTokens() here.
    return HttpResponse.json(issueTokens(user));
  }),

  http.post('*/api/auth/logout', async ({ request }) => {
    await wait();
    const b = await body(request);
    refreshTokens.delete(str(b.refreshToken));
    saveTokens();
    return new HttpResponse(null, { status: 204 });
  }),

  http.get('*/api/auth/me', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    return user ? HttpResponse.json(toApiUser(user)) : unauthorized();
  }),

  http.post('*/api/auth/register', async ({ request }) => {
    await wait();
    const b = await body(request);
    // Email is optional on the real API; null keeps two patients without one from clashing.
    const email = str(b.email).toLowerCase() || null;
    const password = str(b.password);
    const fullName = str(b.fullName);
    const phone = normalizePhone(b.phone);
    const invalid = validate({
      email: email !== null && !/^\S+@\S+\.\S+$/.test(email) && 'Enter a valid email address',
      phone: !phone && 'Enter a valid mobile number',
      birthDate: !isBirthDate(str(b.birthDate)) && 'Enter a date in the past',
      password: passwordTooShort(password),
      fullName: !fullName && 'Full name is required',
    });
    if (invalid) return invalid;

    if (email && users.some((u) => u.email === email)) {
      return error(409, 'email_taken', 'Email is already registered');
    }
    if (users.some((u) => u.phone === phone)) {
      return error(409, 'phone_taken', 'Mobile number is already registered');
    }
    const user: MockUser = {
      id: `u-${crypto.randomUUID()}`,
      email,
      phone,
      password,
      fullName,
      role: 'patient',
      mustChangePassword: false,
      branchIds: [],
    };
    addRegisteredUser(user);
    return HttpResponse.json(authResponse(user), { status: 201 });
  }),

  http.post('*/api/auth/forgot-password', async () => {
    await wait();
    return HttpResponse.json(
      { message: 'If that email has an account, a reset link is on its way.' },
      { status: 202 },
    );
  }),

  http.post('*/api/auth/reset-password', async ({ request }) => {
    await wait();
    const b = await body(request);
    const token = str(b.token);
    const newPassword = str(b.newPassword);
    const invalid = validate({
      token: !token && 'Token is required',
      newPassword: passwordTooShort(newPassword),
    });
    if (invalid) return invalid;

    if (token !== 'valid-token') {
      return error(400, 'invalid_or_expired_token', 'Reset link is invalid or has expired');
    }
    return new HttpResponse(null, { status: 204 });
  }),

  http.post('*/api/auth/change-password', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const b = await body(request);
    const currentPassword = str(b.currentPassword);
    const newPassword = str(b.newPassword);
    const invalid = validate({
      currentPassword: !currentPassword && 'Current password is required',
      newPassword: passwordTooShort(newPassword),
    });
    if (invalid) return invalid;

    if (currentPassword !== user.password) {
      return error(403, 'wrong_current_password', 'Current password is incorrect');
    }
    user.password = newPassword;
    user.mustChangePassword = false;
    saveUsers();
    return new HttpResponse(null, { status: 204 });
  }),
];

const branchHandlers = [
  // Any signed-in user may list the branches, as on the real server.
  http.get('*/api/branches', async ({ request }) => {
    await wait();
    return authedUser(request) ? HttpResponse.json(branches) : unauthorized();
  }),
];

// GET /patients as the real server answers it: search, home branch, last visit, any of several
// statuses (balance or recall), one sort and pages of { items, total, page, pageSize }.
const VISIT_DAYS: Record<string, number> = { today: 0, '7d': 7, '30d': 30 };
const PATIENT_STATUSES = ['has_balance', 'overdue_recall', 'due_today'];
const PATIENT_SORTS = ['name', 'recent', 'balance', 'next_recall'];
const patientHandlers = [
  http.get('*/api/patients', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    // An empty status= is no filter; an unknown value is a 422, as on the real server.
    const statuses = (q.get('status') ?? '').split(',').filter(Boolean);
    const sort = q.get('sort') ?? 'name';
    const lastVisit = q.get('lastVisit');
    const invalid = validate({
      status:
        statuses.some((s) => !PATIENT_STATUSES.includes(s)) &&
        'Use has_balance, overdue_recall or due_today.',
      sort: !PATIENT_SORTS.includes(sort) && 'Use name, recent, balance or next_recall.',
      lastVisit:
        lastVisit !== null && !Object.hasOwn(VISIT_DAYS, lastVisit) && 'Use today, 7d or 30d.',
    });
    if (invalid) return invalid;
    const today = manilaToday();
    // Name, code, phone or email, as on the real server. The phone is also matched the way the desk
    // types it ("0917 555 0101").
    const search = q.get('search');
    const found = search
      ? patients.filter((p) =>
          matchesSearch(
            search,
            p.name,
            p.code,
            p.phone ?? '',
            p.phone ? formatPhone(p.phone) : '',
            'email' in p ? String(p.email) : '',
          ),
        )
      : patients;
    let rows = found.map((p) => {
      const home = branches.find((b) => p.branch && b.name.endsWith(p.branch));
      return {
        id: p.id,
        code: p.code,
        fullName: p.name,
        phone: p.phone ? normalizePhone(p.phone) : null,
        homeBranch: home ? { id: home.id, code: home.code, name: home.name } : null,
        lastVisit: p.lastVisit ? `${p.lastVisit}T09:00:00+08:00` : null,
        visitCount: p.visits,
        balance: p.balance,
        nextRecall: p.nextRecall,
      };
    });
    const homeBranchId = q.get('homeBranchId');
    if (homeBranchId) rows = rows.filter((r) => r.homeBranch?.id === homeBranchId);
    if (lastVisit !== null) {
      const within = VISIT_DAYS[lastVisit];
      rows = rows.filter(
        (r) => r.lastVisit && daysSince(r.lastVisit.slice(0, 10), today) <= within,
      );
    }
    // status=a,b keeps a patient that matches at least one.
    if (statuses.length)
      rows = rows.filter(
        (r) =>
          (statuses.includes('has_balance') && r.balance > 0) ||
          (statuses.includes('overdue_recall') && r.nextRecall && r.nextRecall < today) ||
          (statuses.includes('due_today') && r.nextRecall === today),
      );
    rows.sort((a, b) =>
      sort === 'balance'
        ? b.balance - a.balance
        : sort === 'recent'
          ? (b.lastVisit ?? '').localeCompare(a.lastVisit ?? '')
          : sort === 'next_recall'
            ? // Soonest first; patients with no recall go last.
              (a.nextRecall ?? '9999').localeCompare(b.nextRecall ?? '9999')
            : a.fullName.localeCompare(b.fullName),
    );
    const page = Math.max(1, Number(q.get('page') ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(q.get('pageSize') ?? 20)));
    const items = rows.slice((page - 1) * pageSize, page * pageSize);
    return HttpResponse.json({ items, total: rows.length, page, pageSize });
  }),
];

// The appointments endpoints as the real server answers them: list a range, and one POST per step.
// The demo agenda is copied once, so a step or a cancel survives until the page reloads.
const API_STATUS: Record<VisitStatus, string> = {
  Pending: 'pending',
  Booked: 'confirmed',
  Waiting: 'checked_in',
  'In exam': 'in_exam',
  'Exam done': 'exam_done',
  Completed: 'completed',
  Cancelled: 'cancelled',
  'No-show': 'no_show',
};
let visits: Appointment[] = [...agenda];
// Which status a step needs the visit to be in, and where it goes (the server answers 409 otherwise).
const STEPS: Record<string, { from: VisitStatus[]; to: VisitStatus }> = {
  confirm: { from: ['Pending'], to: 'Booked' },
  'check-in': { from: ['Booked'], to: 'Waiting' },
  complete: { from: ['Exam done'], to: 'Completed' },
  'no-show': { from: ['Booked', 'Pending'], to: 'No-show' },
  cancel: { from: ['Pending', 'Booked'], to: 'Cancelled' },
};
const toApiAppointment = (v: Appointment) => ({
  id: v.id,
  status: API_STATUS[v.status],
  source: 'staff',
  startsAt: `${v.day}T${to24(v.time)}:00+08:00`,
  reason: v.service,
  notes: v.note ?? null,
  cancelledBy: v.cancelledBy ?? null,
  cancelledAt: v.cancelledOn ? `${v.cancelledOn}T09:00:00+08:00` : null,
  branch: branches.find((b) => b.code === v.branch) ?? branches[0],
  optometrist: v.doctor ? { id: v.doctor, fullName: v.doctor } : null,
  patient: { id: v.patientId ?? v.patient, code: v.patientId ?? '', fullName: v.patient },
});
export const appointmentHandlers = [
  http.get('*/api/appointments', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    const from = q.get('from') ?? q.get('date') ?? '0000-00-00';
    const to = q.get('to') ?? q.get('date') ?? '9999-99-99';
    const branchId = q.get('branchId');
    const code = branches.find((b) => b.id === branchId)?.code;
    const items = visits
      .filter((v) => v.day >= from && v.day <= to && (!code || v.branch === code))
      .map(toApiAppointment);
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 });
  }),
  http.post('*/api/appointments/:id/:action', async ({ request, params }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const step = STEPS[String(params.action)];
    const visit = visits.find((v) => v.id === params.id);
    if (!step || !visit) return error(404, 'not_found', 'Appointment not found');
    if (!step.from.includes(visit.status))
      return error(409, 'invalid_status', 'That step is not allowed from the current status');
    const { cancelledBy } = await body(request);
    const next: Appointment = {
      ...visit,
      status: step.to,
      ...(step.to === 'Cancelled' && {
        cancelledBy: (cancelledBy as Appointment['cancelledBy']) ?? 'clinic',
        cancelledOn: manilaToday(),
      }),
    };
    visits = visits.map((v) => (v.id === visit.id ? next : v));
    return HttpResponse.json(toApiAppointment(next));
  }),
];

// Every mock endpoint. Later phases add their own handlers and list them here.
export const handlers = [
  ...authHandlers,
  ...branchHandlers,
  ...patientHandlers,
  ...appointmentHandlers,
];
