import { delay, HttpResponse, http } from 'msw';
import {
  users,
  addRegisteredUser,
  saveUsers,
  toApiUser,
  type MockUser,
  branches,
} from '@/mocks/users';
import {
  addDays,
  formatManilaTime,
  isBirthDate,
  manilaDayKey,
  manilaMinutes,
  manilaToday,
} from '@/lib/dates';
import { MAX_MONEY, toCentavos } from '@/lib/money';
import { randomId } from '@/lib/storage';
import { matchesSearch, formatDocNo, formatPhone, normalizePhone } from '@/lib/format';
import { daysSince } from '@/features/patients/rules';
import {
  patients,
  agenda,
  doctors,
  jobOrders as seededJobs,
  myExams,
  receipts,
  recalls as seededRecalls,
  scans,
  stock,
} from '@/mocks/demo';
import { readSavedList, readSavedListOr, writeSavedList } from '@/mocks/storage';
import { from24, minutesOf, to24 } from '@/features/appointments/rules';
import { REPAIR_SHOP } from '@/api/orders';
import { SLOT_LENGTHS } from '@/features/schedules/useDoctorHours';
import { DISCOUNT, LENS_OPTION } from '@/features/orders/rules';
import type {
  Appointment,
  Company,
  JobOrder,
  Reading,
  Recall,
  RevenueReport,
  VisitStatus,
} from '@/types/clinic';
import type { StockItem } from '@/mocks/demo';

// Helpers every handler uses (the tests use some too).

// A short fake network delay in the browser, like a fast connection, so loading states still show;
// none in tests, so they stay fast.
const wait = () =>
  import.meta.env.MODE === 'test' ? Promise.resolve() : delay(100 + Math.random() * 100);

const error = (status: number, code: string, message: string, fields?: Record<string, string>) =>
  HttpResponse.json({ error: { code, message, ...(fields && { fields }) } }, { status });

const validation = (fields: Record<string, string>) =>
  error(422, 'validation_failed', 'Validation failed', fields);

// Each check maps a field to its error message, or false when the field is fine.
// Returns the 422 response when any check failed, otherwise null.
function validate(checks: Record<string, string | false>) {
  const fields = Object.fromEntries(Object.entries(checks).filter(([, message]) => message));
  return Object.keys(fields).length ? validation(fields as Record<string, string>) : null;
}

const passwordTooShort = (password: string) => password.length < 8 && 'Use at least 8 characters';

const unauthorized = () => error(401, 'unauthorized', 'Missing or invalid access token');

// The signed-in user for a request, read from its "Authorization: Bearer access-<id>" header.
// A token sent without the Bearer prefix is rejected, as the real server does.
export function authedUser(request: Request) {
  const header = request.headers.get('Authorization') ?? '';
  if (!header.startsWith('Bearer ')) return undefined;
  const token = header.slice('Bearer '.length);
  return users.find((u) => `access-${u.id}` === token);
}

const body = async (request: Request) =>
  ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

// refresh token -> user id, rotated on every refresh. Kept in localStorage (the real API keeps them
// in its database) and read afresh on every call: each tab runs its own copy of this fake server,
// and a copy that remembered the list from when its tab loaded would refuse a token another tab
// was just given, signing every tab out.
const TOKENS_KEY = 'ocula.mock.refreshTokens';
const isTokenEntry = (entry: unknown): entry is [string, string] =>
  Array.isArray(entry) &&
  entry.length === 2 &&
  typeof entry[0] === 'string' &&
  typeof entry[1] === 'string';
const loadTokens = () => new Map<string, string>(readSavedList(TOKENS_KEY).filter(isTokenEntry));
const saveTokens = (tokens: Map<string, string>) => writeSavedList(TOKENS_KEY, [...tokens]);

function issueTokens(user: MockUser, tokens = loadTokens()) {
  const refreshToken = `refresh-${user.id}-${randomId()}`;
  tokens.set(refreshToken, user.id);
  saveTokens(tokens);
  return { accessToken: `access-${user.id}`, refreshToken, expiresIn: 900 };
}

// What login and register return: fresh tokens plus the user.
const authResponse = (user: MockUser) => ({ ...issueTokens(user), user: toApiUser(user) });

function signIn(user: MockUser, extra: { deviceToken?: string } = {}) {
  user.lastLoginAt = new Date().toISOString();
  allAudit().unshift(auditEntry('auth.login', user, user.lastLoginAt));
  return HttpResponse.json({ ...authResponse(user), ...extra });
}

// Clinic sign-in codes. The fake server never emails: the code is always this one.
export const MOCK_CODE = '123456';
const challenges = new Map<
  string,
  { userId: string; attempts: number; sentAt: number; sends: number }
>();
const codeStep = (challengeId: string, email: string) => ({
  step: 'code',
  challengeId,
  expiresIn: 300,
  sentTo: `${email[0]}•••@${email.split('@')[1]}`,
});

const authHandlers = [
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
    if (user.isActive === false)
      return error(
        403,
        'account_disabled',
        'This account has been disabled. Please contact the clinic.',
      );
    // Right password, wrong sign-in page (left out: no check, as the server does for old clients).
    const portal = str(b.portal);
    if (portal && (portal === 'clinic') !== (user.role !== 'patient'))
      return error(
        403,
        'wrong_portal',
        portal === 'patient'
          ? 'This is the patient sign-in. Clinic staff sign in on the clinic page.'
          : 'This is the clinic sign-in. Patients sign in on the patient page.',
      );
    // Clinic accounts confirm with an emailed code, unless this device is remembered (never admin).
    if (
      user.role !== 'patient' &&
      !(user.role !== 'admin' && b.deviceToken === `device-${user.id}`)
    ) {
      if (!user.email)
        return error(
          403,
          'email_required',
          'Your account needs an email address for the sign-in code. Please ask the admin to add one.',
        );
      const challengeId = randomId();
      challenges.set(challengeId, { userId: user.id, attempts: 0, sentAt: Date.now(), sends: 1 });
      return HttpResponse.json(codeStep(challengeId, user.email));
    }
    return signIn(user);
  }),

  http.post('*/api/auth/login/verify', async ({ request }) => {
    await wait();
    const b = await body(request);
    const ch = challenges.get(str(b.challengeId));
    const user = users.find((u) => u.id === ch?.userId);
    if (!ch || !user)
      return error(400, 'code_expired', 'This code has expired. Please sign in again.');
    if (str(b.code).replace(/\s/g, '') !== MOCK_CODE) {
      ch.attempts += 1;
      const left = 5 - ch.attempts;
      if (left <= 0) {
        challenges.delete(str(b.challengeId));
        return error(429, 'too_many_attempts', 'Too many wrong codes. Please sign in again.');
      }
      const message = `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`;
      return error(400, 'code_invalid', message, { code: message });
    }
    challenges.delete(str(b.challengeId));
    const remember = b.rememberDevice === true && user.role !== 'admin';
    return signIn(user, remember ? { deviceToken: `device-${user.id}` } : {});
  }),

  http.post('*/api/auth/login/resend', async ({ request }) => {
    await wait();
    const id = str((await body(request)).challengeId);
    const ch = challenges.get(id);
    const user = users.find((u) => u.id === ch?.userId);
    if (!ch || !user?.email)
      return error(400, 'code_expired', 'This code has expired. Please sign in again.');
    const left = Math.ceil((ch.sentAt + 30_000 - Date.now()) / 1000);
    if (left > 0)
      return HttpResponse.json(
        { error: { code: 'too_many_attempts', message: 'Too many attempts.' } },
        { status: 429, headers: { 'Retry-After': String(left) } },
      );
    if (ch.sends >= 4)
      return error(
        429,
        'too_many_attempts',
        'We already sent several codes. Please sign in again.',
      );
    Object.assign(ch, { sentAt: Date.now(), sends: ch.sends + 1 });
    return HttpResponse.json(codeStep(id, user.email));
  }),

  http.post('*/api/auth/refresh', async ({ request }) => {
    await wait();
    const b = await body(request);
    const token = str(b.refreshToken);
    const tokens = loadTokens();
    const userId = tokens.get(token);
    const user = users.find((u) => u.id === userId);
    if (!user) return error(401, 'invalid_refresh_token', 'Invalid refresh token');
    // Unlike the server, the token just used stays valid until the new one is used: in dev every
    // code change reloads the page, often mid-refresh, which would lose the new token and sign the
    // user out. So this user's other tokens go, this one stays.
    for (const [t, id] of tokens) if (id === user.id && t !== token) tokens.delete(t);
    // issueTokens saves the token list, so no saveTokens() here.
    return HttpResponse.json(issueTokens(user, tokens));
  }),

  http.post('*/api/auth/logout', async ({ request }) => {
    await wait();
    const b = await body(request);
    const tokens = loadTokens();
    tokens.delete(str(b.refreshToken));
    saveTokens(tokens);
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
      // As the server will require (Renz's next merge): the Data Privacy Notice ticked.
      privacyConsent: b.privacyConsent !== true && 'Agree to the Data Privacy Notice to continue',
      companyId:
        Boolean(b.companyId) &&
        !companies.some((c) => c.id === b.companyId) &&
        'Choose your company from the list.',
    });
    if (invalid) return invalid;

    if (email && users.some((u) => u.email === email)) {
      return error(409, 'email_taken', 'Email is already registered');
    }
    if (users.some((u) => u.phone === phone)) {
      return error(409, 'phone_taken', 'Mobile number is already registered');
    }
    const user: MockUser = {
      id: `u-${randomId()}`,
      email,
      phone,
      password,
      fullName,
      role: 'patient',
      mustChangePassword: false,
      branchIds: [],
    };
    addRegisteredUser(user);
    // An employee's file, linked to their company, so they join its field-work queue as Registered.
    // shortcut: a walk-in sign-up gets no patient file here; add one if a screen needs it.
    if (b.companyId) {
      const n = 1001 + patients.length;
      const file = {
        id: formatDocNo('P', n),
        code: formatDocNo('P', n),
        name: fullName,
        phone,
        lastVisit: null,
        nextRecall: null,
        branch: null,
        balance: 0,
        visits: 0,
      };
      patients.push(file);
      patientCompany.set(file.id, String(b.companyId));
    }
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

// The weekly hours and the one-day changes, as GET /schedules and /schedule-changes answer them.
const branchRef = (code: string) => {
  const b = branches.find((x) => x.code === code) ?? branches[0];
  return { id: b.id, code: b.code, name: b.name };
};
const doctorRef = (name: string) => ({ id: name, fullName: name });
const toApiChange = (c: MockChange) => ({
  id: c.id,
  date: c.date,
  branch: branchRef(c.branch),
  optometrist: doctorRef(c.doctor),
  replaces: doctorRef(c.replaces),
  reason: c.reason,
  movedAppointments: c.moved.length,
});
// The doctor's booked visits (pending or confirmed) at the branch that day.
const bookedOf = (doctor: string, branch: string, day: string) =>
  visits.filter(
    (v) =>
      v.doctor === doctor &&
      v.branch === branch &&
      v.day === day &&
      (v.status === 'Pending' || v.status === 'Booked'),
  );
const scheduleHandlers = [
  // The public doctors list: each doctor with hours, and the branches they work at.
  http.get('*/api/catalog/optometrists', async () => {
    await wait();
    const names = [...new Set(allHours().map((h) => h.doctor))];
    return HttpResponse.json(
      names.map((name) => ({
        ...doctorRef(name),
        branches: [
          ...new Set(
            allHours()
              .filter((h) => h.doctor === name)
              .map((h) => h.branch),
          ),
        ].map(branchRef),
      })),
    );
  }),
  http.get('*/api/schedules', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const q = new URL(request.url).searchParams;
    const code = branches.find((b) => b.id === q.get('branchId'))?.code;
    const dow = q.get('dayOfWeek');
    const rows = allHours()
      .filter((h) => (!code || h.branch === code) && (dow === null || h.day === Number(dow)))
      .map(toApiHours);
    return HttpResponse.json(rows);
  }),
  // Add, change or remove a doctor's hours (admin, staff), checked as the server does: the times,
  // the visit length, and no overlap with the same doctor's hours at that branch that day.
  http.post('*/api/schedules', async ({ request }) => saveHours(request)),
  http.patch('*/api/schedules/:id', async ({ request, params }) =>
    saveHours(request, String(params.id)),
  ),
  http.delete('*/api/schedules/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin' && user.role !== 'staff')
      return error(403, 'forbidden', 'Admins and staff only.');
    if (!allHours().some((h) => h.id === params.id))
      return error(404, 'not_found', 'Schedule not found.');
    hoursList = allHours().filter((h) => h.id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),
  http.get('*/api/schedule-changes', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    const code = branches.find((b) => b.id === q.get('branchId'))?.code;
    const date = q.get('date');
    return HttpResponse.json(
      changeList
        .filter((c) => (!code || c.branch === code) && (!date || c.date === date))
        .map(toApiChange),
    );
  }),
  // The covering doctor takes the away doctor's booked visits that day at that branch, unless they
  // already have visits at those times (409 covering_doctor_busy, nothing moves).
  http.post('*/api/schedule-changes', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin' && user.role !== 'staff')
      return error(403, 'forbidden', 'Admins and staff only.');
    const b = await body(request);
    const branch = branches.find((x) => x.id === b.branchId);
    const date = str(b.date);
    const doctor = str(b.optometristId);
    const replaces = str(b.replacesId);
    const invalid = validate({
      date: date < manilaToday() && 'Choose today or a later date.',
      branchId: !branch && 'This branch does not exist.',
      optometristId: doctor === replaces && 'Choose a different doctor.',
    });
    if (invalid) return invalid;
    if (!branch) return error(422, 'validation_failed', 'This branch does not exist.');
    if (
      changeList.some((c) => c.branch === branch.code && c.date === date && c.replaces === replaces)
    )
      return error(
        409,
        'schedule_change_exists',
        `${replaces} is already covered at ${branch.name} on that day. Undo that change first.`,
      );
    const moving = bookedOf(replaces, branch.code, date);
    // shortcut: a clash is the same day and time; the server also counts overlapping visits and
    // travel time between branches. Match it if a test needs those.
    const clashes = moving
      .filter((m) =>
        visits.some((v) => v.doctor === doctor && v.day === date && v.time === m.time && active(v)),
      )
      .map((m) => m.time);
    if (clashes.length)
      return error(
        409,
        'covering_doctor_busy',
        `${doctor} is not free at ${clashes.join(', ')}. Move those visits first.`,
      );
    const ids = moving.map((v) => v.id);
    visits = visits.map((v) => (ids.includes(v.id) ? { ...v, doctor, doctorId: doctor } : v));
    const change: MockChange = {
      id: `sc-${randomId()}`,
      date,
      branch: branch.code,
      doctor,
      replaces,
      reason: str(b.reason) || null,
      moved: ids,
    };
    changeList = [...changeList, change];
    return HttpResponse.json(toApiChange(change), { status: 201 });
  }),
  // Undo: the moved visits go back to the scheduled doctor.
  http.delete('*/api/schedule-changes/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin' && user.role !== 'staff')
      return error(403, 'forbidden', 'Admins and staff only.');
    const change = changeList.find((c) => c.id === params.id);
    if (!change) return error(404, 'not_found', 'Schedule change not found.');
    if (change.date < manilaToday())
      return error(409, 'invalid_status', 'A change for a past day cannot be undone.');
    // The scheduled doctor must be free again at the moved visits' times.
    const back = visits.filter((v) => change.moved.includes(v.id));
    const busy = back
      .filter((m) =>
        visits.some(
          (v) => v.doctor === change.replaces && v.day === m.day && v.time === m.time && active(v),
        ),
      )
      .map((m) => m.time);
    if (busy.length)
      return error(
        409,
        'replaced_doctor_busy',
        `${change.replaces} is not free at ${busy.join(', ')}. Move those visits first.`,
      );
    visits = visits.map((v) =>
      change.moved.includes(v.id)
        ? { ...v, doctor: change.replaces, doctorId: change.replaces }
        : v,
    );
    changeList = changeList.filter((c) => c.id !== change.id);
    return new HttpResponse(null, { status: 204 });
  }),
];

// The clinic settings (this visit only), with the server's defaults and checks.
const DEFAULT_SETTINGS = {
  recallIntervalMonths: 12,
  recallWindowDays: 30,
  lowStockThreshold: 3,
  forcePasswordChange: true,
  travelMinutes: 30,
};
let clinicSettings = DEFAULT_SETTINGS;
const settingsHandlers = [
  http.get('*/api/settings', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    return HttpResponse.json(clinicSettings);
  }),
  http.patch('*/api/settings', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin') return error(403, 'forbidden', 'Admins only.');
    const b = await body(request);
    const inRange = (key: string, min: number, max: number) =>
      key in b &&
      (!Number.isInteger(b[key]) || (b[key] as number) < min || (b[key] as number) > max) &&
      `Use ${min} to ${max}.`;
    const invalid = validate({
      recallIntervalMonths:
        'recallIntervalMonths' in b &&
        ![6, 12, 24].includes(b.recallIntervalMonths as number) &&
        'Choose 6, 12 or 24 months.',
      recallWindowDays: inRange('recallWindowDays', 1, 90),
      lowStockThreshold: inRange('lowStockThreshold', 0, 100),
      travelMinutes: inRange('travelMinutes', 0, 180),
    });
    if (invalid) return invalid;
    clinicSettings = { ...clinicSettings, ...b };
    return HttpResponse.json(clinicSettings);
  }),
];

// The audit log (this visit only): a few demo entries, then every sign-in here.
type AuditSubject = { entityId?: string | null; entity?: string; data?: unknown };
const auditEntry = (
  action: string,
  who: MockUser | undefined,
  at: string,
  { entityId = null, entity = action.split('.')[0], data }: AuditSubject = {},
) => ({
  id: `al-${randomId()}`,
  action,
  entity,
  entityId,
  data,
  createdAt: at,
  user: who ? { id: who.id, fullName: who.fullName, email: who.email ?? '', role: who.role } : null,
});
let auditList: ReturnType<typeof auditEntry>[] | undefined;
const allAudit = () =>
  (auditList ??= [
    auditEntry(
      'settings.update',
      users.find((u) => u.role === 'admin'),
      hoursAgo(3),
    ),
    auditEntry(
      'user.reset_password',
      users.find((u) => u.role === 'admin'),
      hoursAgo(5),
    ),
    auditEntry(
      'order.confirm',
      users.find((u) => u.role === 'staff'),
      hoursAgo(26),
    ),
    auditEntry('appointment.no_show_auto', undefined, hoursAgo(30)),
  ]);
const auditHandlers = [
  http.get('*/api/audit-logs', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin') return error(403, 'forbidden', 'Admins only.');
    const q = new URL(request.url).searchParams;
    const page = Number(q.get('page') ?? 1);
    const size = Number(q.get('pageSize') ?? 20);
    const action = q.get('action');
    const userId = q.get('userId');
    const from = q.get('from');
    const to = q.get('to');
    const rows = allAudit()
      .filter((e) => !action || e.action.startsWith(action))
      .filter((e) => !userId || e.user?.id === userId)
      .filter((e) => !from || Date.parse(e.createdAt) >= Date.parse(from))
      .filter((e) => !to || Date.parse(e.createdAt) <= Date.parse(to))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return HttpResponse.json({
      items: rows.slice((page - 1) * size, page * size),
      total: rows.length,
      page,
      pageSize: size,
    });
  }),
];

// The admin's tools: the nightly jobs run now. Recalls here come from the demo data, so the run
// finds nothing new; the no-show job marks earlier days' pending and booked visits.
const toolHandlers = [
  http.post('*/api/recalls/run', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin') return error(403, 'forbidden', 'Admins only.');
    return HttpResponse.json({
      created: 0,
      replaced: 0,
      booked: 0,
      notified: 0,
      staffSummaries: 0,
    });
  }),
  http.post('*/api/appointments/mark-no-shows', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin') return error(403, 'forbidden', 'Admins only.');
    const today = manilaToday();
    // Earlier days, and today at a branch whose closing time has passed.
    const closed = (code: string) =>
      manilaMinutes() >=
      minutesOf(from24(branches.find((b) => b.code === code)?.closingTime ?? '23:59'));
    const stale = visits.filter(
      (v) =>
        (v.day < today || (v.day === today && closed(v.branch))) &&
        (v.status === 'Pending' || v.status === 'Booked'),
    );
    const ids = stale.map((v) => v.id);
    visits = visits.map((v) => (ids.includes(v.id) ? { ...v, status: 'No-show' } : v));
    return HttpResponse.json({
      marked: stale.length,
      branches: branches.map((b) => ({
        code: b.code,
        marked: stale.filter((v) => v.branch === b.code).length,
      })),
    });
  }),
];

const branchHandlers = [
  // Any signed-in user may list the branches, as on the real server.
  http.get('*/api/branches', async ({ request }) => {
    await wait();
    return authedUser(request) ? HttpResponse.json(branches) : unauthorized();
  }),
  // The admin changes a branch (this visit only), checked as the server does.
  http.patch('*/api/branches/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin') return error(403, 'forbidden', 'Admins only.');
    const branch = branches.find((b) => b.id === params.id);
    if (!branch) return error(404, 'not_found', 'Branch not found.');
    const b = await body(request);
    // The server's limits: name 120, address 300, phone 40 characters.
    const tooLong = (key: string, max: number) =>
      key in b && str(b[key]).length > max && `Use ${max} characters or fewer`;
    const invalid = validate({
      name: ('name' in b && !str(b.name) && 'Enter the branch name.') || tooLong('name', 120),
      address: tooLong('address', 300),
      phone: tooLong('phone', 40),
      closingTime:
        'closingTime' in b &&
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(str(b.closingTime)) &&
        'Use a time like 17:00.',
    });
    if (invalid) return invalid;
    // A copy, so the seed branches (PASAY, TAGUIG) stay as they are for resetMockData.
    const changed = {
      ...branch,
      ...('name' in b && { name: str(b.name) }),
      ...('address' in b && { address: str(b.address) || null }),
      ...('phone' in b && { phone: str(b.phone) || null }),
      ...(typeof b.onlineBookingEnabled === 'boolean' && {
        onlineBookingEnabled: b.onlineBookingEnabled,
      }),
      ...('closingTime' in b && { closingTime: str(b.closingTime) }),
    };
    branches[branches.indexOf(branch)] = changed;
    return HttpResponse.json(changed);
  }),
];

// The company list, checked as the server does: anyone at the clinic lists and adds, the admin
// renames, merges and removes. Names differing only in case, spaces or punctuation are the same.
// The first 4 patients work at Acme Corporation, the next 2 at its duplicate ACME Corp.
// shortcut: nothing is kept on reload.
const companyKey = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
let companies: Omit<Company, 'patientCount'>[] = [
  {
    id: 'co-acme',
    name: 'Acme Corporation',
    createdBy: null,
    createdAt: '2026-11-20T09:00:00+08:00',
  },
  {
    id: 'co-acme-2',
    name: 'ACME Corp',
    createdBy: null,
    createdAt: '2026-12-10T14:00:00+08:00',
  },
  {
    id: 'co-blue',
    name: 'Blue Harbor Logistics',
    createdBy: null,
    createdAt: '2026-12-12T10:30:00+08:00',
  },
];
const companySeed = structuredClone(companies);
// patient id -> company id. The rest of the demo patients are walk-ins.
let patientCompany = new Map<string, string>(
  patients.slice(0, 6).map((p, i) => [p.id, i < 4 ? 'co-acme' : 'co-acme-2']),
);
const patientCompanySeed = [...patientCompany];
// Field visit id -> the company it was checked in at.
const fieldVisits = new Map<string, string>();
const QUEUE_ORDER = ['in_exam', 'waiting', 'registered', 'done'] as const;
const queueStatusOf = (status: VisitStatus | undefined): (typeof QUEUE_ORDER)[number] =>
  status === 'Waiting'
    ? 'waiting'
    : status === 'In exam'
      ? 'in_exam'
      : status === 'Exam done' || status === 'Completed'
        ? 'done'
        : 'registered';
const withCount = (c: (typeof companies)[number]): Company => ({
  ...c,
  patientCount: [...patientCompany.values()].filter((id) => id === c.id).length,
});

// The name in the body, or the 422 / 409 the server gives for it. `self` is the one being renamed.
function companyName(b: Record<string, unknown>, self?: string) {
  const name = str(b.name).replace(/\s+/g, ' ');
  const invalid = validate({
    name:
      (!name && 'Enter the company name.') || (name.length > 120 && 'Use 120 characters or fewer'),
  });
  if (invalid) return { refused: invalid };
  const taken = companies.find((c) => c.id !== self && companyKey(c.name) === companyKey(name));
  if (taken) {
    const message = `${taken.name} is already on the list.`;
    return { refused: error(409, 'company_exists', message, { name: message }) };
  }
  return { name };
}

const companyHandlers = [
  http.get('*/api/companies', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic accounts only.');
    const search = (new URL(request.url).searchParams.get('search') ?? '').toLowerCase();
    const items = companies
      .filter((c) => c.name.toLowerCase().includes(search))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(withCount);
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 });
  }),
  http.post('*/api/companies', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin' && user.role !== 'staff')
      return error(403, 'forbidden', 'Admins and staff only.');
    const { name, refused } = companyName(await body(request));
    if (refused) return refused;
    const company = {
      id: `co-${randomId()}`,
      name,
      createdBy: { id: user.id, fullName: user.fullName },
      createdAt: new Date().toISOString(),
    };
    companies.push(company);
    return HttpResponse.json(withCount(company), { status: 201 });
  }),
  http.patch('*/api/companies/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin') return error(403, 'forbidden', 'Admins only.');
    const company = companies.find((c) => c.id === params.id);
    if (!company) return error(404, 'not_found', 'Company not found.');
    const { name, refused } = companyName(await body(request), company.id);
    if (refused) return refused;
    company.name = name;
    return HttpResponse.json(withCount(company));
  }),
  http.post('*/api/companies/:id/merge', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin') return error(403, 'forbidden', 'Admins only.');
    const from = companies.find((c) => c.id === params.id);
    if (!from) return error(404, 'not_found', 'Company not found.');
    const intoId = str((await body(request)).intoId);
    if (intoId === from.id) return validation({ intoId: 'Choose a different company to keep.' });
    const into = companies.find((c) => c.id === intoId);
    if (!into) return validation({ intoId: 'This company does not exist.' });
    patientCompany.forEach((id, patient) => id === from.id && patientCompany.set(patient, into.id));
    companies.splice(companies.indexOf(from), 1);
    return HttpResponse.json(withCount(into));
  }),
  http.delete('*/api/companies/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin') return error(403, 'forbidden', 'Admins only.');
    const company = companies.find((c) => c.id === params.id);
    if (!company) return error(404, 'not_found', 'Company not found.');
    if (withCount(company).patientCount > 0)
      return error(
        409,
        'company_in_use',
        'This company has patients or field visits. Merge it into another company instead.',
      );
    companies.splice(companies.indexOf(company), 1);
    return new HttpResponse(null, { status: 204 });
  }),
  // /register/company's search, no sign-in: 3+ letters, up to 5, names starting with it first.
  http.get('*/api/catalog/companies', async ({ request }) => {
    await wait();
    const search = str(new URL(request.url).searchParams.get('search')).toLowerCase();
    if (search.length < 3) return validation({ search: 'Type at least 3 letters.' });
    const starts = (c: { name: string }) => (c.name.toLowerCase().startsWith(search) ? 0 : 1);
    const found = companies
      .filter((c) => c.name.toLowerCase().includes(search))
      .sort((a, b) => starts(a) - starts(b) || a.name.localeCompare(b.name))
      .slice(0, 5)
      .map(({ id, name }) => ({ id, name }));
    return HttpResponse.json(found);
  }),
  // Field work, as the server answers it: a company's queue for today, and checking a patient in.
  http.get('*/api/field-work/queue', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic accounts only.');
    const q = new URL(request.url).searchParams;
    const company = companies.find((c) => c.id === q.get('companyId'));
    if (!company) return validation({ companyId: 'Choose a company from the list.' });
    const today = manilaToday();
    // As branchFilter: the branch asked for, else all for the admin and their own for the rest.
    const codes = branches
      .filter((b) =>
        q.get('branchId')
          ? b.id === q.get('branchId')
          : user.role === 'admin' || user.branchIds.includes(b.id),
      )
      .map((b) => b.code);
    // The latest field visit that day not cancelled, at a branch the person sees.
    const visitOf = (id: string) =>
      visits
        .filter(
          (v) =>
            v.patientId === id &&
            v.day === today &&
            v.status !== 'Cancelled' &&
            codes.includes(v.branch) &&
            fieldVisits.get(v.id) === company.id,
        )
        .sort((a, b) => Date.parse(instant(a.day, a.time)) - Date.parse(instant(b.day, b.time)))
        .at(-1);
    const items = patients
      .filter((p) => patientCompany.get(p.id) === company.id || visitOf(p.id))
      .map((p) => {
        const visit = visitOf(p.id);
        return {
          patient: { id: p.id, code: p.code, fullName: p.name, phone: p.phone },
          queueStatus: queueStatusOf(visit?.status),
          appointment: visit ? { startsAt: instant(visit.day, visit.time) } : null,
        };
      })
      .sort(
        (a, b) =>
          QUEUE_ORDER.indexOf(a.queueStatus) - QUEUE_ORDER.indexOf(b.queueStatus) ||
          a.patient.fullName.localeCompare(b.patient.fullName),
      );
    const counts = Object.fromEntries(
      QUEUE_ORDER.map((s) => [s, items.filter((i) => i.queueStatus === s).length]),
    );
    return HttpResponse.json({
      company: { id: company.id, name: company.name },
      date: today,
      counts: { ...counts, total: items.length },
      items,
    });
  }),
  http.post('*/api/field-work/check-in', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin' && user.role !== 'staff')
      return error(403, 'forbidden', 'Admins and staff only.');
    const b = await body(request);
    const company = companies.find((c) => c.id === b.companyId);
    const patient = patients.find((p) => p.id === b.patientId);
    const branch = branches.find((x) => x.id === b.branchId);
    const invalid = validate({
      companyId: !company && 'Choose a company from the list.',
      patientId: !patient && 'This patient does not exist.',
      branchId: !branch && 'This branch does not exist.',
    });
    if (invalid) return invalid;
    if (!company || !patient || !branch)
      return error(422, 'validation_failed', 'Validation failed');
    const linked = patientCompany.get(patient.id);
    if (linked && linked !== company.id)
      return error(
        409,
        'other_company',
        `This patient is listed under ${companies.find((c) => c.id === linked)?.name ?? 'another company'}. Change the company on the patient file first.`,
      );
    const today = manilaToday();
    if (visits.some((v) => v.patientId === patient.id && v.day === today && fieldVisits.has(v.id)))
      return error(409, 'already_checked_in', 'This patient is already checked in today.');
    // A walk-in employee without a company yet gets linked to the site.
    patientCompany.set(patient.id, company.id);
    const now = new Date().toISOString();
    const visit: Appointment = {
      id: `a-field-${Date.now()}-${visits.length}`,
      patient: patient.name,
      patientId: patient.id,
      branch: branch.code,
      day: today,
      time: formatManilaTime(now),
      service: 'Eye exam',
      doctor: null,
      status: 'Waiting',
    };
    visits = [...visits, visit];
    fieldVisits.set(visit.id, company.id);
    return HttpResponse.json(toApiAppointment(visit), { status: 201 });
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
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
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
    const companyId = q.get('companyId');
    const hasCompany = q.get('hasCompany');
    let rows = found
      .filter((p) => !companyId || patientCompany.get(p.id) === companyId)
      .filter((p) => hasCompany === null || patientCompany.has(p.id) === (hasCompany === 'true'))
      .map((p) => {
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
          company:
            companies
              .filter((c) => c.id === patientCompany.get(p.id))
              .map(({ id, name }) => ({ id, name }))[0] ?? null,
        };
      });
    const homeBranchIds = q.get('homeBranchId')?.split(',');
    if (homeBranchIds) rows = rows.filter((r) => homeBranchIds.includes(r.homeBranch?.id ?? ''));
    if (lastVisit !== null) {
      const within = VISIT_DAYS[lastVisit];
      rows = rows.filter(
        (r) => r.lastVisit && daysSince(r.lastVisit.slice(0, 10), today) <= within,
      );
    }
    const hasAccount = q.get('hasAccount');
    if (hasAccount) rows = rows.filter((r) => patientLogins.has(r.id) === (hasAccount === 'true'));
    // status=a,b keeps a patient that matches at least one.
    if (statuses.length)
      rows = rows.filter(
        (r) =>
          (statuses.includes('has_balance') && r.balance > 0) ||
          (statuses.includes('overdue_recall') && r.nextRecall && r.nextRecall < today) ||
          (statuses.includes('due_today') && r.nextRecall === today),
      );
    // Ties go by name, as on the real server.
    rows.sort(
      (a, b) =>
        (sort === 'balance'
          ? b.balance - a.balance
          : sort === 'recent'
            ? (b.lastVisit ?? '').localeCompare(a.lastVisit ?? '')
            : sort === 'next_recall'
              ? // Soonest first; patients with no recall go last.
                (a.nextRecall ?? '9999').localeCompare(b.nextRecall ?? '9999')
              : 0) || a.fullName.localeCompare(b.fullName),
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
// Which status a step needs the visit to be in, and where it goes (the server answers 409
// otherwise).
const STEPS: Record<string, { from: VisitStatus[]; to: VisitStatus }> = {
  confirm: { from: ['Pending'], to: 'Booked' },
  'check-in': { from: ['Booked'], to: 'Waiting' },
  complete: { from: ['Exam done'], to: 'Completed' },
  'no-show': { from: ['Booked', 'Pending'], to: 'No-show' },
  'undo-no-show': { from: ['No-show'], to: 'Waiting' },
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
  patient: {
    id: v.patientId ?? v.patient,
    code: v.patientId ?? '',
    fullName: v.patient,
    phone: v.phone ?? patients.find((p) => p.id === v.patientId)?.phone ?? null,
    // A login exists when one of the fake accounts is this patient.
    hasAccount: Boolean(v.patientId) && users.some((u) => u.patientId === v.patientId),
  },
  lastContactedAt: v.lastContactedOn ? `${v.lastContactedOn}T10:00:00+08:00` : null,
  contactedBy: v.contactedBy ? { id: v.contactedBy, fullName: v.contactedBy } : null,
});
// The real clinic week (1 = Monday … 5 = Friday): Taguig in the day by doctor, Pasay in the evening
// for both, and Dr. Jun's Pasay morning when someone books it. doctors[0] is Dr. Jun, doctors[1]
// Dr. Daisie; the doctor's id is the name. Times are "HH:MM", 30-minute slots.
const WEEKDAYS = [1, 2, 3, 4, 5];
// One-day doctor changes (this visit only): on `date` at `branch` (a code), `doctor` is in instead of
// `replaces`, whose visits `moved` went to them.
interface MockChange {
  id: string;
  date: string;
  branch: string;
  doctor: string;
  replaces: string;
  reason: string | null;
  moved: string[];
}
let changeList: MockChange[] = [];
const doctorInFor = (branch: string, day: string, doctor: string) =>
  changeList.find((c) => c.branch === branch && c.date === day && c.replaces === doctor)?.doctor ??
  doctor;

// Built when asked, not on load: tests replace the doctors list with their own.
function schedule() {
  const [jun, daisie] = doctors;
  return [
    { branch: 'TAGUIG', doctor: jun, days: [1, 3, 5], from: '09:00', to: '17:00' },
    // Tue/Thu he comes from the other clinic to help Dr. Daisie for the last hour and a half.
    { branch: 'TAGUIG', doctor: jun, days: [2, 4], from: '15:30', to: '17:00' },
    { branch: 'TAGUIG', doctor: daisie, days: [2, 4], from: '09:00', to: '17:00' },
    { branch: 'PASAY', doctor: jun, days: WEEKDAYS, from: '09:00', to: '10:00' },
    { branch: 'PASAY', doctor: jun, days: WEEKDAYS, from: '17:00', to: '18:30' },
    { branch: 'PASAY', doctor: daisie, days: WEEKDAYS, from: '17:00', to: '18:30' },
  ].filter((s) => s.doctor);
}
// The weekly hours as the admin edits them (this visit only): one row per doctor, branch and day,
// starting from the clinic's hours above.
interface MockHours {
  id: string;
  branch: string;
  doctor: string;
  day: number;
  from: string;
  to: string;
  slot: number;
}
let hoursList: MockHours[] | undefined;
const allHours = () =>
  (hoursList ??= schedule().flatMap((s) =>
    s.days.map((day) => ({
      id: `${s.branch}-${s.doctor}-${day}-${s.from}`,
      branch: s.branch,
      doctor: s.doctor,
      day,
      from: s.from,
      to: s.to,
      slot: 30,
    })),
  ));
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
async function saveHours(request: Request, id?: string) {
  await wait();
  const user = authedUser(request);
  if (!user) return unauthorized();
  if (user.role !== 'admin' && user.role !== 'staff')
    return error(403, 'forbidden', 'Admins and staff only.');
  const old = id ? allHours().find((h) => h.id === id) : undefined;
  if (id && !old) return error(404, 'not_found', 'Schedule not found.');
  const b = await body(request);
  const branch = branches.find((x) => x.id === b.branchId)?.code ?? old?.branch;
  const next: MockHours = {
    id: old?.id ?? `sch-${randomId()}`,
    branch: branch ?? '',
    doctor: typeof b.optometristId === 'string' ? b.optometristId : (old?.doctor ?? ''),
    day: typeof b.dayOfWeek === 'number' ? b.dayOfWeek : (old?.day ?? -1),
    from: typeof b.startTime === 'string' ? b.startTime : (old?.from ?? ''),
    to: typeof b.endTime === 'string' ? b.endTime : (old?.to ?? ''),
    slot: typeof b.slotMinutes === 'number' ? b.slotMinutes : (old?.slot ?? 30),
  };
  const invalid = validate({
    optometristId: !next.doctor && 'Choose the optometrist.',
    branchId: !branch && 'Choose a branch.',
    dayOfWeek: !(next.day >= 0 && next.day <= 6) && 'Choose a day.',
    startTime: !CLOCK.test(next.from) && 'Use 24-hour time like 09:00.',
    endTime:
      (!CLOCK.test(next.to) && 'Use 24-hour time like 17:00.') ||
      (next.to <= next.from && 'End after the start.'),
    slotMinutes: !SLOT_LENGTHS.includes(next.slot) && 'Choose 15, 20, 30, 45 or 60 minutes.',
  });
  if (invalid) return invalid;
  const clash = allHours().find(
    (h) =>
      h.id !== next.id &&
      h.doctor === next.doctor &&
      h.branch === next.branch &&
      h.day === next.day &&
      h.from < next.to &&
      next.from < h.to,
  );
  if (clash)
    return error(
      409,
      'schedule_overlap',
      `This overlaps ${clash.from}–${clash.to} at ${toApiHours(clash).branch.name}.`,
    );
  hoursList = old ? allHours().map((h) => (h.id === next.id ? next : h)) : [...allHours(), next];
  return HttpResponse.json(toApiHours(next), { status: old ? 200 : 201 });
}
const toApiHours = (h: MockHours) => ({
  id: h.id,
  optometrist: { id: h.doctor, fullName: h.doctor },
  branch: (() => {
    const b = branches.find((x) => x.code === h.branch) ?? branches[0];
    return { id: b.id, code: b.code, name: b.name };
  })(),
  dayOfWeek: h.day,
  startTime: h.from,
  endTime: h.to,
  slotMinutes: h.slot,
  isActive: true,
});
// Travel: a doctor seen at one branch before 10:00 cannot be at the other branch before 10:00.
const morning = (time: string) => to24(time) < '10:00';
const active = (v: Appointment) => v.status !== 'Cancelled' && v.status !== 'No-show';
// Visits the server counts as closed: no more steps or calls.
const CLOSED: VisitStatus[] = ['Completed', 'Cancelled', 'No-show'];

// Is `doctor` busy at `time` on `day` for `branch`? Busy with their own visit at either branch (or
// a morning visit at the other branch), or with a visit that has no doctor at this branch. A visit
// being moved (`moving`) never blocks its own new time.
const held = (branch: string, day: string, time: string, doctor: string, moving?: string) =>
  visits.some(
    (v) =>
      v.id !== moving &&
      active(v) &&
      v.day === day &&
      (v.doctor === doctor
        ? v.time === time || (v.branch !== branch && morning(v.time) && morning(time))
        : v.doctor === null && v.branch === branch && v.time === time),
  );
// The 409 a booking or a move to `time` gets: the doctor is busy then (slot_taken), or the patient
// already has a visit then (patient_busy). null when it fits.
function clash(
  branch: string,
  day: string,
  time: string,
  doctor: string | null,
  patientId: string | undefined,
  moving?: string,
) {
  if (doctor && held(branch, day, time, doctor, moving))
    return error(409, 'slot_taken', 'That time is no longer free. Please choose another.');
  const busy = visits.some(
    (v) =>
      v.id !== moving && active(v) && v.patientId === patientId && v.day === day && v.time === time,
  );
  return busy ? error(409, 'patient_busy', 'This patient already has a visit at that time.') : null;
}
// The server's cap on a patient's own pending or confirmed visits.
const ONLINE_CAP = 2;
const instant = (day: string, time: string) => `${day}T${to24(time)}:00+08:00`;

// Every scheduled doctor's slots at `branch` that day, each free or taken, soonest first.
function slotsOn(branch: string, day: string) {
  const weekday = new Date(`${day}T12:00:00+08:00`).getUTCDay();
  const now = Date.now();
  return allHours()
    .filter((s) => s.branch === branch && s.day === weekday)
    .map((s) => ({ ...s, doctor: doctorInFor(branch, day, s.doctor) }))
    .flatMap((s) => {
      const [from, to] = [s.from, s.to].map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
      const out = [];
      for (let m = from; m < to; m += s.slot) {
        const hh = String(Math.floor(m / 60)).padStart(2, '0');
        const time = from24(`${hh}:${String(m % 60).padStart(2, '0')}`);
        out.push({
          optometrist: { id: s.doctor, fullName: s.doctor },
          startsAt: instant(day, time),
          available: !held(branch, day, time, s.doctor) && Date.parse(instant(day, time)) > now,
        });
      }
      return out;
    })
    .sort(
      (a, b) =>
        a.startsAt.localeCompare(b.startsAt) ||
        a.optometrist.fullName.localeCompare(b.optometrist.fullName),
    );
}

const appointmentHandlers = [
  http.get('*/api/appointments/slots', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    const branch = branches.find((b) => b.id === q.get('branchId'));
    const date = q.get('date') ?? '';
    const invalid = validate({
      branchId: !branch && 'Choose a branch.',
      date: !/^\d{4}-\d{2}-\d{2}$/.test(date) && 'Use a date like 2026-12-01.',
    });
    if (invalid) return invalid;
    if (!branch) return error(422, 'validation_failed', 'Choose a branch.');
    return HttpResponse.json({ date, branch, slots: slotsOn(branch.code, date) });
  }),
  // Staff booking: saved as confirmed. A patient books themselves (whatever patientId says), saved
  // as pending, at most ONLINE_CAP pending or confirmed visits from today (409 too_many_upcoming).
  // 409 slot_taken when the doctor is busy then, patient_busy when the patient has a visit then.
  http.post('*/api/appointments', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const self = user.role === 'patient';
    const sent = await body(request);
    const { branchId, optometristId, reason } = sent;
    // A walk-in comes with no time: the visit starts now, as on the real server.
    const startsAt =
      sent.source === 'walk_in' && !sent.startsAt ? new Date().toISOString() : sent.startsAt;
    const patientId = self ? user.patientId : sent.patientId;
    const patient = patients.find((p) => p.id === patientId);
    const branch = branches.find((b) => b.id === branchId);
    const invalid = validate({
      patientId: !patient && 'This patient does not exist.',
      branchId: !branch && 'Choose a branch.',
      startsAt:
        (typeof startsAt !== 'string' || Number.isNaN(Date.parse(startsAt))) && 'Choose a time.',
    });
    if (invalid) return invalid;
    if (!patient || !branch) return error(422, 'validation_failed', 'Validation failed');
    const day = manilaDayKey(String(startsAt));
    const time = formatManilaTime(String(startsAt));
    const doctor = typeof optometristId === 'string' ? optometristId : null;
    const refused = clash(branch.code, day, time, doctor, patient.id);
    if (refused) return refused;
    const holding = visits.filter(
      (v) =>
        v.patientId === patient.id &&
        v.day >= manilaToday() &&
        (v.status === 'Pending' || v.status === 'Booked'),
    ).length;
    if (self && holding >= ONLINE_CAP)
      return error(
        409,
        'too_many_upcoming',
        `You already have ${holding} upcoming appointments. Cancel or finish one before booking another, or call the clinic.`,
      );
    const visit: Appointment = {
      id: `a-${Date.now()}-${visits.length}`,
      patient: patient.name,
      patientId: patient.id,
      branch: branch.code,
      day,
      time,
      service: typeof reason === 'string' && reason ? reason : 'Eye exam',
      doctor,
      status: self ? 'Pending' : 'Booked',
    };
    visits = [...visits, visit];
    // Booking closes the patient's open recalls, as the server's closeRecalls does.
    recallList = allRecalls().map((r) =>
      r.patientId === patient.id && (r.state === 'pending' || r.state === 'notified')
        ? { ...r, state: 'booked' }
        : r,
    );
    return HttpResponse.json(toApiAppointment(visit), { status: 201 });
  }),
  // Moves a Pending or Booked visit at its own branch, keeping its status; the doctor stays unless
  // another is sent.
  http.patch('*/api/appointments/:id/reschedule', async ({ request, params }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const visit = visits.find((v) => v.id === params.id);
    if (!visit) return error(404, 'not_found', 'Appointment not found.');
    if (visit.status !== 'Pending' && visit.status !== 'Booked')
      return error(409, 'invalid_status', 'Only pending or confirmed appointments can be moved.');
    const { startsAt, optometristId } = await body(request);
    if (typeof startsAt !== 'string' || Number.isNaN(Date.parse(startsAt)))
      return error(422, 'validation_failed', 'Validation failed', {
        startsAt: 'Enter a valid date and time.',
      });
    const day = manilaDayKey(startsAt);
    const time = formatManilaTime(startsAt);
    const doctor = typeof optometristId === 'string' ? optometristId : visit.doctor;
    const refused = clash(visit.branch, day, time, doctor, visit.patientId, visit.id);
    if (refused) return refused;
    const moved: Appointment = { ...visit, day, time, doctor };
    visits = visits.map((v) => (v.id === visit.id ? moved : v));
    return HttpResponse.json(toApiAppointment(moved));
  }),
  // The signed-in patient's own visits: upcoming (still to come and open) soonest first, then past
  // latest first, the last 50.
  http.get('*/api/me/appointments', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'patient') return error(403, 'forbidden', 'Patients only.');
    const today = manilaToday();
    const open: VisitStatus[] = ['Pending', 'Booked', 'Waiting', 'In exam', 'Exam done'];
    const at = (v: Appointment) => instant(v.day, v.time);
    const mine = visits.filter((v) => v.patientId === user.patientId);
    const isUpcoming = (v: Appointment) => v.day >= today && open.includes(v.status);
    return HttpResponse.json({
      upcoming: mine
        .filter(isUpcoming)
        .sort((a, b) => at(a).localeCompare(at(b)))
        .map(toApiAppointment),
      past: mine
        .filter((v) => !isUpcoming(v))
        .sort((a, b) => at(b).localeCompare(at(a)))
        .slice(0, 50)
        .map(toApiAppointment),
    });
  }),
  http.get('*/api/appointments', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    const from = q.get('from') ?? q.get('date') ?? '0000-00-00';
    const to = q.get('to') ?? q.get('date') ?? '9999-99-99';
    const branchId = q.get('branchId');
    const code = branches.find((b) => b.id === branchId)?.code;
    const open = q.get('open') === 'true';
    const status = q.get('status');
    const items = visits
      .filter((v) => v.day >= from && v.day <= to && (!code || v.branch === code))
      .filter((v) => !open || !CLOSED.includes(v.status))
      .filter((v) => !status || API_STATUS[v.status] === status)
      .map(toApiAppointment);
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 });
  }),
  http.post('*/api/appointments/:id/:action', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const step = STEPS[String(params.action)];
    const visit = visits.find((v) => v.id === params.id);
    // The "called" mark: no status change, refused once the visit is closed.
    if (params.action === 'contacted' && visit) {
      if (CLOSED.includes(visit.status))
        return error(409, 'invalid_status', 'This visit is already closed.');
      const called: Appointment = {
        ...visit,
        lastContactedOn: manilaToday(),
        contactedBy: user.fullName,
      };
      visits = visits.map((v) => (v.id === visit.id ? called : v));
      return HttpResponse.json(toApiAppointment(called));
    }
    if (!step || !visit) return error(404, 'not_found', 'Appointment not found');
    if (params.action === 'undo-no-show') {
      if (user.role !== 'admin') return error(403, 'forbidden', 'Admins only.');
      if (visit.status !== 'No-show')
        return error(409, 'invalid_status', 'Only a no-show can be undone.');
      const busy = clash(visit.branch, visit.day, visit.time, null, visit.patientId, visit.id);
      if (busy) return busy;
      allAudit().unshift(
        auditEntry('appointment.no_show_undo', user, new Date().toISOString(), {
          entityId: visit.id,
          data: { status: { from: 'no_show', to: 'checked_in' } },
        }),
      );
    }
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

// Exams as the server keeps them: today's demo scans to begin with. Start exam adds a draft, and
// the final prescription makes it final; each moves its visit on (In exam, then Exam done), as the
// server does. The doctor's id is the name, as for the slots.
const RX = [
  'odSphere',
  'odCylinder',
  'odAxis',
  'odAdd',
  'osSphere',
  'osCylinder',
  'osAxis',
  'osAdd',
  'pd',
] as const;
type Rx = Record<(typeof RX)[number], number | null>;
// An exam's written part, beside the numbers.
const TEXT = ['chiefComplaint', 'odVa', 'osVa', 'diagnosis', 'recommendations'] as const;
interface MockExam extends Rx, Partial<Record<(typeof TEXT)[number], string | null>> {
  id: string;
  status: 'draft' | 'final';
  day: string;
  time: string;
  appointmentId: string | null;
  patientId: string;
  patient: string;
  branch: string;
  doctor: string;
  // The slip photo's storage path, once attached.
  photo?: string;
  notes?: string;
  // The prescription's own values once they differ from the exam's (a correction to either).
  prescription?: RxValues;
}
// A prescription's values; prescribedBy is the doctor's id (their name here).
type RxValues = Partial<Rx> & {
  type?: string;
  expiresAt?: string | null;
  notes?: string | null;
  prescribedBy?: string | null;
};
// A prescription from another clinic (no exam here), kept for its patient.
interface MockOutsideRx {
  id: string;
  patientId: string;
  issuedAt: string;
  values: RxValues;
}
const fromReading = (od: Reading, os: Reading): Rx => {
  const n = (s: string) => (s.trim() === '' ? null : Number(s));
  return {
    odSphere: n(od[0]),
    odCylinder: n(od[1]),
    odAxis: n(od[2]),
    odAdd: null,
    osSphere: n(os[0]),
    osCylinder: n(os[1]),
    osAxis: n(os[2]),
    osAdd: null,
    pd: null,
  };
};
// Built when first asked, not on load: tests replace the samples with their own.
let examList: MockExam[] | null = null;
const seedExams = (): MockExam[] => [
  ...scans.map((s): MockExam => ({
    id: s.id,
    status: s.status === 'Exam done' ? 'final' : 'draft',
    day: manilaToday(),
    time: s.time,
    appointmentId: null,
    patientId: patients.find((p) => p.name === s.patient)?.id ?? s.patient,
    patient: s.patient,
    branch: s.branch,
    doctor: doctors[0] ?? 'Dr. Demo',
    ...fromReading(s.od, s.os),
  })),
  // Every visit In exam has its draft, as on the server: Delete draft puts it back to Waiting.
  ...visits
    .filter((v) => v.status === 'In exam' && v.day === manilaToday())
    .map((v): MockExam => ({
      ...fromReading(['', '', ''], ['', '', '']),
      id: `ex-${v.id}`,
      status: 'draft',
      day: v.day,
      time: v.time,
      appointmentId: v.id,
      patientId: v.patientId ?? v.patient,
      patient: v.patient,
      branch: v.branch,
      doctor: v.doctor ?? doctors[0] ?? 'Dr. Demo',
    })),
  ...myExams.map(({ od, os, ...e }): MockExam => ({
    ...e,
    status: 'final',
    appointmentId: null,
    patient: patients.find((p) => p.id === e.patientId)?.name ?? e.patientId,
    ...fromReading(od, os),
  })),
];
const allExams = () => (examList ??= seedExams());
const toApiExam = (e: MockExam) => ({
  ...Object.fromEntries(RX.map((k) => [k, e[k]])),
  id: e.id,
  status: e.status,
  examinedAt: instant(e.day, e.time),
  appointmentId: e.appointmentId,
  patient: { id: e.patientId, code: e.patientId, fullName: e.patient },
  branch: branches.find((b) => b.code === e.branch) ?? branches[0],
  optometrist: { id: e.doctor, fullName: e.doctor },
  ocrImagePath: e.photo ?? null,
  ...Object.fromEntries(TEXT.map((k) => [k, e[k] ?? null])),
});
// A prescription as the server sends it; expired once its day has passed.
const rxView = (id: string, examId: string | null, issuedAt: string, v: RxValues) => ({
  ...Object.fromEntries(RX.map((k) => [k, v[k] ?? null])),
  id,
  examId,
  type: v.type ?? 'spectacles',
  notes: v.notes ?? null,
  expiresAt: v.expiresAt ?? null,
  prescribedBy: v.prescribedBy ? doctorRef(v.prescribedBy) : null,
  issuedAt,
  isExpired: Boolean(v.expiresAt && v.expiresAt < manilaToday()),
});
// The values of the prescription a final exam stands in for: the exam's numbers and doctor, expiring
// 12 months after the exam (the server's default), then any correction.
const rxValuesOf = (e: MockExam): RxValues => ({
  ...Object.fromEntries(RX.map((k) => [k, e[k]])),
  notes: e.notes ?? null,
  expiresAt: `${Number(e.day.slice(0, 4)) + 1}${e.day.slice(4)}`,
  prescribedBy: e.doctor,
  ...e.prescription,
});
const prescriptionOf = (e: MockExam) =>
  rxView(`rx-${e.id}`, e.id, instant(e.day, e.time), rxValuesOf(e));
let outsideList: MockOutsideRx[] = [];
const outsideOf = (patientId: string | undefined) =>
  outsideList
    .filter((o) => o.patientId === patientId)
    .map((o) => rxView(o.id, null, o.issuedAt, o.values));
// The signed-in patient's own final exams, newest first (none for a login without a file).
const myFinalExams = (patientId: string | undefined) =>
  allExams()
    .filter((e) => e.patientId === patientId && e.status === 'final')
    .sort((a, b) => instant(b.day, b.time).localeCompare(instant(a.day, a.time)));
// Photos sent to the fake file storage, by path, as links the browser can show.
const stored = new Map<string, string>();
// The numbers sent, checked as the server does (422 with a message per field). Missing ones are
// left out, so a prescription keeps the exam's.
function rxFrom(sent: Record<string, unknown>) {
  const fields: Record<string, string> = {};
  const out: Partial<Rx> = {};
  for (const k of RX) {
    const v = sent[k];
    if (v === undefined) continue;
    if (v !== null && (typeof v !== 'number' || Number.isNaN(v))) {
      fields[k] = 'Enter a number.';
      continue;
    }
    if (typeof v === 'number') {
      const quarter = Number.isInteger(v * 4);
      if (k.endsWith('Sphere') && (v < -30 || v > 30 || !quarter))
        fields[k] = 'Use -30.00 to +30.00 in 0.25 steps.';
      if (k.endsWith('Cylinder') && (v < -10 || v > 10 || !quarter))
        fields[k] = 'Use -10.00 to +10.00 in 0.25 steps.';
      if (k.endsWith('Axis') && (!Number.isInteger(v) || v < 1 || v > 180))
        fields[k] = 'Use a whole number from 1 to 180.';
      if (k.endsWith('Add') && (v < 0.75 || v > 4 || !quarter))
        fields[k] = 'Use +0.75 to +4.00 in 0.25 steps.';
      if (k === 'pd' && (v < 50 || v > 75 || !Number.isInteger(Math.round(v * 1000) / 100)))
        fields[k] = 'Use +50.0 to +75.0 mm in 0.1 steps.';
    }
    out[k] = v;
  }
  return { fields, out };
}
// Both spheres stay filled on a final exam or a prescription, as on the server.
const sphereErrors = (values: Partial<Rx>) => ({
  ...(values.odSphere == null && { odSphere: 'Enter the sphere for the right eye (OD).' }),
  ...(values.osSphere == null && { osSphere: 'Enter the sphere for the left eye (OS).' }),
});
// A cylinder needs its axis, and an axis needs a cylinder, as on the server.
const axisErrors = (v: Partial<Rx>) =>
  Object.fromEntries(
    (['od', 'os'] as const).flatMap((eye) => {
      const cylinder = v[`${eye}Cylinder`];
      const axis = v[`${eye}Axis`];
      if (cylinder != null && cylinder !== 0 && axis == null)
        return [[`${eye}Axis`, 'Enter the axis (1–180) for this cylinder.']];
      if (cylinder == null && axis != null)
        return [[`${eye}Axis`, 'Leave the axis empty when there is no cylinder.']];
      return [];
    }),
  );
// What an edit changed, for the audit log: { field: { from, to } }, same values left out.
const changesOf = (
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  keys: readonly string[],
) =>
  Object.fromEntries(
    keys.filter((k) => before[k] !== after[k]).map((k) => [k, { from: before[k], to: after[k] }]),
  );
// A final exam or a prescription is corrected by the admin, or a doctor at the exam's branch (an
// outside prescription by any doctor).
const correctionRefused = (user: MockUser, exam?: MockExam) =>
  user.role !== 'optometrist' && user.role !== 'admin'
    ? error(403, 'forbidden', 'Optometrists and the admin only.')
    : user.role === 'optometrist' &&
        exam &&
        !user.branchIds.includes(branches.find((b) => b.code === exam.branch)?.id ?? '')
      ? error(403, 'branch_forbidden', 'You do not work at this branch.')
      : undefined;
const moveVisit = (id: string | null, from: VisitStatus[], to: VisitStatus) => {
  visits = visits.map((v) => (v.id === id && from.includes(v.status) ? { ...v, status: to } : v));
};

const examHandlers = [
  // The patient's own: final exams with the doctor's notes (no staff or OCR fields), and the
  // prescriptions naming the doctor only.
  http.get('*/api/me/exams', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'patient') return error(403, 'forbidden', 'Patients only.');
    return HttpResponse.json(
      myFinalExams(user.patientId).map((e) => {
        const { code, name } = branchRef(e.branch);
        return {
          ...Object.fromEntries(RX.map((k) => [k, e[k]])),
          id: e.id,
          examinedAt: instant(e.day, e.time),
          branch: { code, name },
          optometrist: e.doctor,
          chiefComplaint: null,
          odVa: null,
          osVa: null,
          diagnosis: e.diagnosis ?? null,
          recommendations: null,
        };
      }),
    );
  }),
  http.get('*/api/me/prescriptions', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'patient') return error(403, 'forbidden', 'Patients only.');
    return HttpResponse.json(
      [...myFinalExams(user.patientId).map(prescriptionOf), ...outsideOf(user.patientId)].map(
        (rx) => ({ ...rx, prescribedBy: rx.prescribedBy?.fullName ?? null }),
      ),
    );
  }),
  http.get('*/api/exams', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    const from = q.get('from') ?? '0000-00-00';
    const to = q.get('to') ?? '9999-99-99';
    const code = branches.find((b) => b.id === q.get('branchId'))?.code;
    const status = q.get('status');
    const doctor = q.get('optometristId');
    const patientId = q.get('patientId');
    const items = allExams()
      .filter(
        (e) =>
          e.day >= from &&
          e.day <= to &&
          (!code || e.branch === code) &&
          (!status || e.status === status) &&
          (!doctor || e.doctor === doctor) &&
          (!patientId || e.patientId === patientId),
      )
      .map(toApiExam);
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 });
  }),
  // A draft exam for a checked-in visit. 409 appointment_has_exam or invalid_status.
  http.post('*/api/exams', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const sent = await body(request);
    const visit = visits.find((v) => v.id === sent.appointmentId);
    const branch = branches.find((b) => b.id === sent.branchId);
    const invalid = validate({
      appointmentId: !visit && 'Choose a checked-in visit.',
      branchId: !branch && 'Choose a branch.',
      optometristId: typeof sent.optometristId !== 'string' && 'Choose the optometrist.',
    });
    if (invalid) return invalid;
    if (!visit || !branch) return error(422, 'validation_failed', 'Validation failed');
    if (allExams().some((e) => e.appointmentId === visit.id))
      return error(409, 'appointment_has_exam', 'This visit already has an exam.');
    if (visit.status !== 'Waiting' && visit.status !== 'In exam')
      return error(409, 'invalid_status', 'Only a checked-in visit can be examined.');
    const { fields, out } = rxFrom(sent);
    if (Object.keys(fields).length)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', fields);
    const exam: MockExam = {
      ...fromReading(['', '', ''], ['', '', '']),
      ...out,
      id: `ex-${Date.now()}-${allExams().length}`,
      status: 'draft',
      day: manilaToday(),
      time: formatManilaTime(new Date().toISOString()),
      appointmentId: visit.id,
      patientId: visit.patientId ?? visit.patient,
      patient: visit.patient,
      branch: branch.code,
      doctor: String(sent.optometristId),
    };
    examList = [exam, ...allExams()];
    // Starting the exam moves the visit to In exam at once, readings or not, as on the server.
    moveVisit(visit.id, ['Waiting'], 'In exam');
    return HttpResponse.json(toApiExam(exam), { status: 201 });
  }),
  // A draft's numbers changed (an empty box sent as null clears one). The first reading moves the
  // visit to In exam, as on the server. A final exam is corrected by a doctor or the admin: it stays
  // final, its prescription keeps its own numbers, and the change is in the audit log.
  http.patch('*/api/exams/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const exam = allExams().find((e) => e.id === params.id);
    if (!exam) return error(404, 'not_found', 'Exam not found.');
    const final = exam.status === 'final';
    if (final && user.role === 'staff')
      return error(
        409,
        'exam_final',
        'This exam is final. Only an optometrist or the admin can correct it.',
      );
    if (!final && user.role === 'admin')
      return error(403, 'forbidden', 'The admin can only correct final exams.');
    const refused = final && correctionRefused(user, exam);
    if (refused) return refused;
    const sent = await body(request);
    const { fields, out } = rxFrom(sent);
    const next = { ...exam, ...out };
    for (const k of TEXT) {
      if (sent[k] === undefined) continue;
      next[k] = str(sent[k]) || null;
      if ((k === 'odVa' || k === 'osVa') && str(sent[k]).length > 20)
        fields[k] = 'Use at most 20 characters, like 20/20 or 6/6.';
    }
    if (final) Object.assign(fields, sphereErrors(next), axisErrors(next));
    if (Object.keys(fields).length)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', fields);
    if (final) {
      const changes = changesOf(toApiExam(exam), toApiExam(next), [...RX, ...TEXT]);
      if (Object.keys(changes).length === 0) return HttpResponse.json(toApiExam(exam));
      next.prescription = rxValuesOf(exam);
      allAudit().unshift(
        auditEntry('exam.update', user, new Date().toISOString(), {
          entityId: exam.id,
          entity: 'eye_exam',
          data: changes,
        }),
      );
    }
    examList = allExams().map((e) => (e.id === exam.id ? next : e));
    if (RX.some((k) => next[k] !== null)) moveVisit(exam.appointmentId, ['Waiting'], 'In exam');
    return HttpResponse.json(toApiExam(next));
  }),
  // A draft started by mistake is deleted; its visit goes back to Waiting, as on the server.
  http.delete('*/api/exams/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'staff' && user.role !== 'optometrist')
      return error(403, 'forbidden', 'Staff and optometrists only.');
    const exam = allExams().find((e) => e.id === params.id);
    if (!exam) return error(404, 'not_found', 'Exam not found.');
    if (exam.status === 'final') return error(409, 'exam_final', 'This exam is final.');
    examList = allExams().filter((e) => e.id !== exam.id);
    moveVisit(exam.appointmentId, ['In exam'], 'Waiting');
    return new HttpResponse(null, { status: 204 });
  }),
  // Slip photo, step 1: a link to send the photo to (the fake storage below).
  http.post('*/api/exams/:id/image/upload-url', async ({ request, params }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const exam = allExams().find((e) => e.id === params.id);
    if (!exam) return error(404, 'not_found', 'Exam not found.');
    if (exam.status === 'final') return error(409, 'exam_final', 'This exam is final.');
    const { contentType } = await body(request);
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[
      String(contentType)
    ];
    if (!ext)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', {
        contentType: 'Use a JPEG, PNG or WebP photo.',
      });
    const path = `exams/${exam.id}/${randomId()}.${ext}`;
    return HttpResponse.json({
      path,
      uploadUrl: `${new URL(request.url).origin}/mock-storage/${path}`,
      contentType,
    });
  }),
  // The fake file storage: keeps the photo as a link the browser can show.
  http.put('*/mock-storage/*', async ({ request }) => {
    const path = new URL(request.url).pathname.replace(/^\/mock-storage\//, '');
    const photo = await request.blob();
    // Tests run without a browser, where object links do not exist.
    stored.set(path, typeof URL.createObjectURL === 'function' ? URL.createObjectURL(photo) : path);
    return new HttpResponse(null, { status: 200 });
  }),
  // Slip photo, step 2: attach it. The visit moves to In exam, as with a first reading.
  http.put('*/api/exams/:id/image', async ({ request, params }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const exam = allExams().find((e) => e.id === params.id);
    if (!exam) return error(404, 'not_found', 'Exam not found.');
    const { path } = await body(request);
    if (typeof path !== 'string' || !stored.has(path))
      return error(422, 'validation_failed', 'Please check the highlighted fields.', {
        path: 'The photo has not been uploaded yet.',
      });
    const next = { ...exam, photo: path };
    examList = allExams().map((e) => (e.id === exam.id ? next : e));
    moveVisit(exam.appointmentId, ['Waiting'], 'In exam');
    return HttpResponse.json(toApiExam(next));
  }),
  // Reads the slip as the server does: fills only the empty boxes (cylinder and axis together) from a
  // demo auto-refractor printout, after a pause like Google's, and says which it filled.
  http.post('*/api/exams/:id/ocr', async ({ request, params }) => {
    if (import.meta.env.MODE !== 'test') await delay(1500);
    if (!authedUser(request)) return unauthorized();
    const exam = allExams().find((e) => e.id === params.id);
    if (!exam) return error(404, 'not_found', 'Exam not found.');
    if (exam.status === 'final') return error(409, 'exam_final', 'This exam is already final.');
    if (!exam.photo) return error(422, 'no_image', 'Attach a photo of the slip first.');
    const slip: Rx = {
      odSphere: -1.25,
      odCylinder: -0.5,
      odAxis: 180,
      odAdd: null,
      osSphere: -1,
      osCylinder: -0.75,
      osAxis: 170,
      osAdd: null,
      pd: 62,
    };
    const changes: Partial<Rx> = {};
    for (const eye of ['od', 'os'] as const) {
      if (exam[`${eye}Sphere`] === null) changes[`${eye}Sphere`] = slip[`${eye}Sphere`];
      if (exam[`${eye}Cylinder`] === null && exam[`${eye}Axis`] === null) {
        changes[`${eye}Cylinder`] = slip[`${eye}Cylinder`];
        changes[`${eye}Axis`] = slip[`${eye}Axis`];
      }
    }
    if (exam.pd === null) changes.pd = slip.pd;
    const next = { ...exam, ...changes };
    examList = allExams().map((e) => (e.id === exam.id ? next : e));
    return HttpResponse.json({ ...toApiExam(next), ocrRaw: { filled: Object.keys(changes) } });
  }),
  http.get('*/api/exams/:id/image', async ({ request, params }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const url = stored.get(allExams().find((e) => e.id === params.id)?.photo ?? '');
    return url
      ? HttpResponse.json({ url, expiresIn: 300 })
      : error(404, 'not_found', 'This exam has no photo.');
  }),
  // The final prescription for an exam: numbers left out come from the exam. It finalizes the exam.
  // Without an exam it is an outside prescription, checked but not kept (the record lists exams).
  http.post('*/api/prescriptions', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const sent = await body(request);
    if (!sent.examId) {
      const { fields, out } = rxFrom(sent);
      if (Object.keys(fields).length)
        return error(422, 'validation_failed', 'Please check the highlighted fields.', fields);
      const outside: MockOutsideRx = {
        id: `rx-out-${randomId()}`,
        patientId: String(sent.patientId),
        issuedAt: new Date().toISOString(),
        values: {
          ...out,
          type: str(sent.type) || 'spectacles',
          expiresAt: str(sent.expiresAt) || null,
        },
      };
      outsideList = [outside, ...outsideList];
      return HttpResponse.json(rxView(outside.id, null, outside.issuedAt, outside.values), {
        status: 201,
      });
    }
    const exam = allExams().find((e) => e.id === sent.examId);
    if (!exam) return error(404, 'not_found', 'Exam not found.');
    if (exam.status === 'final')
      return error(409, 'exam_final', 'This exam already has its final prescription.');
    const { fields, out } = rxFrom(sent);
    if (Object.keys(fields).length)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', fields);
    const done: MockExam = { ...exam, ...out, status: 'final' };
    examList = allExams().map((e) => (e.id === exam.id ? done : e));
    moveVisit(exam.appointmentId, ['Waiting', 'In exam'], 'Exam done');
    return HttpResponse.json(
      { id: `rx-${exam.id}`, examId: exam.id, ...Object.fromEntries(RX.map((k) => [k, done[k]])) },
      { status: 201 },
    );
  }),
  // A correction (optometrists and the admin): numbers, type, expiry, notes or doctor; the exam
  // keeps its own. Logged with each change, and only when something changed.
  http.patch('*/api/prescriptions/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const exam = allExams().find((e) => `rx-${e.id}` === params.id && e.status === 'final');
    const outside = outsideList.find((o) => o.id === params.id);
    const current = exam ? rxValuesOf(exam) : outside?.values;
    if (!current) return error(404, 'not_found', 'Prescription not found.');
    const refused = correctionRefused(user, exam);
    if (refused) return refused;
    const sent = await body(request);
    const { fields, out } = rxFrom(sent);
    const { type, expiresAt, notes, prescribedById } = sent;
    const next: RxValues = {
      ...current,
      ...out,
      ...(type !== undefined && { type: String(type) }),
      ...(expiresAt !== undefined && { expiresAt: expiresAt === null ? null : String(expiresAt) }),
      ...(notes !== undefined && { notes: str(notes) || null }),
      ...(typeof prescribedById === 'string' && { prescribedBy: prescribedById }),
    };
    // Checked only when it changes: the original doctor may have left the clinic since.
    if (
      next.prescribedBy &&
      next.prescribedBy !== current.prescribedBy &&
      !allHours().some((h) => h.doctor === next.prescribedBy && (!exam || h.branch === exam.branch))
    )
      fields.prescribedById = 'Choose an active optometrist who works at this branch.';
    Object.assign(fields, sphereErrors(next), axisErrors(next));
    if (typeof expiresAt === 'string' && !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt))
      fields.expiresAt = 'Use a date like 2027-11-25.';
    if (Object.keys(fields).length)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', fields);
    const id = String(params.id);
    const view = (v: RxValues) => rxView(id, exam?.id ?? null, '', v);
    const changes = changesOf(
      { ...view(current), prescribedBy: current.prescribedBy ?? null },
      { ...view(next), prescribedBy: next.prescribedBy ?? null },
      [...RX, 'type', 'notes', 'expiresAt', 'prescribedBy'],
    );
    if (exam)
      examList = allExams().map((e) => (e.id === exam.id ? { ...e, prescription: next } : e));
    else outsideList = outsideList.map((o) => (o.id === id ? { ...o, values: next } : o));
    if (Object.keys(changes).length)
      allAudit().unshift(
        auditEntry('prescription.update', user, new Date().toISOString(), {
          entityId: id,
          data: changes,
        }),
      );
    return HttpResponse.json(exam ? prescriptionOf({ ...exam, prescription: next }) : view(next));
  }),
];

// Recalls as the server keeps them: the demo ones to begin with, built when first asked (tests
// replace the samples). The call list is the open ones (pending or notified), overdue or due within
// 30 days.
let recallList: Recall[] | null = null;
const allRecalls = () => (recallList ??= [...seededRecalls]);
const RECALL_WINDOW = 30;
// The mock's recalls carry no branch, so each belongs to its patient's home branch (the real server
// stores the branch on the recall).
const recallBranch = (r: Recall) => {
  const home = patients.find((p) => p.id === r.patientId)?.branch;
  const b = branches.find((x) => x.name === home);
  return b ? { id: b.id, code: b.code, name: b.name } : null;
};
const toApiRecall = (r: Recall) => ({
  id: r.id,
  patient: {
    id: r.patientId,
    code: r.patientId,
    fullName: r.patient,
    phone: r.phone,
    email: null,
    hasAccount: r.hasAccount,
  },
  branch: recallBranch(r),
  dueDate: r.dueDate,
  daysOverdue: r.daysOverdue,
  reason: r.reason,
  status: r.state,
  lastContactedAt: r.lastContactedOn && `${r.lastContactedOn}T09:00:00+08:00`,
  contactedBy: r.contactedBy ? { id: r.contactedBy, fullName: r.contactedBy } : null,
});
const setRecall = (id: string, change: Partial<Recall>) => {
  recallList = allRecalls().map((r) => (r.id === id ? { ...r, ...change } : r));
  return allRecalls().find((r) => r.id === id);
};

const recallHandlers = [
  http.get('*/api/recalls', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const q = new URL(request.url).searchParams;
    const due = q.get('due');
    const search = q.get('search') ?? '';
    const branchId = q.get('branchId');
    const pageSize = Number(q.get('pageSize') ?? 20);
    const items = allRecalls()
      .filter((r) => r.state === 'pending' || r.state === 'notified')
      .filter((r) => !branchId || recallBranch(r)?.id === branchId)
      .filter((r) =>
        due === 'overdue'
          ? r.daysOverdue > 0
          : due === 'today'
            ? r.daysOverdue === 0
            : r.daysOverdue >= -RECALL_WINDOW,
      )
      .filter((r) => matchesSearch(search, r.patient, r.phone ?? ''))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    return HttpResponse.json({
      items: items.slice(0, pageSize).map(toApiRecall),
      total: items.length,
      page: 1,
      pageSize,
    });
  }),
  http.post('*/api/recalls/:id/:action', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin' && user.role !== 'staff')
      return error(403, 'forbidden', 'Admins and staff only.');
    const r = allRecalls().find((x) => x.id === params.id);
    if (!r) return error(404, 'not_found', 'Recall not found.');
    if (r.state === 'booked' || r.state === 'dismissed')
      return error(409, 'invalid_status', 'This recall is already closed.');
    const next =
      params.action === 'contacted'
        ? setRecall(r.id, {
            state: 'notified',
            lastContactedOn: manilaToday(),
            contactedBy: user.fullName,
          })
        : params.action === 'booked'
          ? setRecall(r.id, { state: 'booked' })
          : params.action === 'dismiss'
            ? setRecall(r.id, { state: 'dismissed' })
            : undefined;
    return next ? HttpResponse.json(toApiRecall(next)) : error(404, 'not_found', 'Not found.');
  }),
];

// What staff changed on a file (PATCH), laid over the sample, and the logins they gave, by patient
// id.
const patientEdits = new Map<string, Record<string, unknown>>();
const patientLogins = new Map<string, { email: string | null; phone: string; isActive: boolean }>();
const temporaryPassword = () => `Temp-${Math.random().toString(36).slice(2, 8)}`;

// The signed-in patient's own file as GET and PATCH /me/patient both answer it (no staff notes);
// undefined for a login that is not a patient's (@Roles('patient')).
const NOT_A_PATIENT = 'Only patients have a patient file.';
function myPatientFile(user: NonNullable<ReturnType<typeof authedUser>>) {
  const p = patients.find((x) => x.id === user.patientId);
  if (user.role !== 'patient' || !p) return undefined;
  const home = branches.find((b) => b.name === p.branch);
  return {
    id: p.id,
    code: p.code,
    fullName: p.name,
    phone: p.phone,
    birthDate: null,
    sex: null,
    address: null,
    occupation: null,
    company: null,
    companyName: null,
    homeBranch: home ? { id: home.id, code: home.code, name: home.name } : null,
    ...patientEdits.get(p.id),
    notes: null,
    account: { id: user.id, email: user.email, phone: user.phone, isActive: true },
  };
}

// One patient's file: its whole history from the stores above (each final exam stands in for its
// prescription), and the staff actions on it (edit, give a login, reset its password). Doctors get
// no orders (null), as on the real server.
const patientFileHandlers = [
  // The signed-in patient's own file, without the staff notes; 403 for a login without one.
  http.get('*/api/me/patient', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const file = myPatientFile(user);
    return file ? HttpResponse.json(file) : error(403, 'forbidden', NOT_A_PATIENT);
  }),
  http.get('*/api/patients/:id/history', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const p = patients.find((x) => x.id === params.id);
    if (!p) return error(404, 'not_found', 'Patient not found.');
    // Every read is logged (who opened whose record), as on the server.
    allAudit().unshift(
      auditEntry('patient.view', user, new Date().toISOString(), { entityId: p.id }),
    );
    const mine = (v: { patientId?: string; patient: string }) =>
      v.patientId === p.id || v.patient === p.name;
    const exams = allExams().filter(mine).reverse();
    const prescriptions = [
      ...exams.filter((e) => e.status === 'final').map(prescriptionOf),
      ...outsideOf(p.id),
    ];
    const seesMoney = user.role !== 'optometrist';
    return HttpResponse.json({
      patient: {
        id: p.id,
        code: p.code,
        fullName: p.name,
        phone: p.phone,
        birthDate: null,
        sex: null,
        address: null,
        occupation: null,
        companyName: null,
        notes: null,
        homeBranch: p.branch ? { name: p.branch } : null,
        ...patientEdits.get(p.id),
        account: patientLogins.get(p.id) ?? null,
      },
      summary: {
        visitCount: p.visits,
        lastVisit: p.lastVisit && `${p.lastVisit}T09:00:00+08:00`,
        balance: seesMoney ? p.balance : null,
        nextRecall: p.nextRecall,
        currentPrescriptionId: prescriptions[0]?.id ?? null,
      },
      visits: visits
        .filter(mine)
        .sort((a, b) => (b.day + to24(b.time)).localeCompare(a.day + to24(a.time)))
        .map(toApiAppointment),
      exams: exams.map(toApiExam),
      prescriptions,
      orders: seesMoney
        ? allOrders()
            .filter((o) => o.patient.id === p.id)
            .map(toApiOrder)
        : null,
      recalls: allRecalls().filter(mine).map(toApiRecall),
    });
  }),
  // A new file (staff): added to the list with the next patient number, at its home branch.
  http.post('*/api/patients', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const sent = await body(request);
    const invalid = validate({ fullName: !str(sent.fullName) && 'Enter the full name.' });
    if (invalid) return invalid;
    const n = 1001 + patients.length;
    const home = branches.find((b) => b.id === sent.homeBranchId);
    const file = {
      id: formatDocNo('P', n),
      code: formatDocNo('P', n),
      name: str(sent.fullName),
      phone: normalizePhone(sent.phone) ?? null,
      lastVisit: null,
      nextRecall: null,
      branch: home?.name ?? null,
      balance: 0,
      visits: 0,
    };
    patients.push(file);
    patientEdits.set(file.id, sent);
    return HttpResponse.json({ ...file, fullName: file.name }, { status: 201 });
  }),
  http.patch('*/api/patients/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const id = String(params.id);
    if (!patients.some((x) => x.id === id)) return error(404, 'not_found', 'Patient not found.');
    const sent = await body(request);
    const invalid = validate({ fullName: !str(sent.fullName) && 'Enter the full name.' });
    if (invalid) return invalid;
    patientEdits.set(id, { ...patientEdits.get(id), ...sent });
    return HttpResponse.json({ id });
  }),
  // A patient changes only their address and occupation (the server drops anything else); an empty
  // one is cleared.
  http.patch('*/api/me/patient', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (!user.patientId || !myPatientFile(user)) return error(403, 'forbidden', NOT_A_PATIENT);
    const sent = await body(request);
    const before = patientEdits.get(user.patientId) ?? {};
    const pick = (key: 'address' | 'occupation') =>
      key in sent ? str(sent[key]) || null : (before[key] ?? null);
    const mine = { address: pick('address'), occupation: pick('occupation') };
    const invalid = validate({
      address:
        String(mine.address ?? '').length > 300 &&
        'address must be shorter than or equal to 300 characters',
      occupation:
        String(mine.occupation ?? '').length > 120 &&
        'occupation must be shorter than or equal to 120 characters',
    });
    if (invalid) return invalid;
    patientEdits.set(user.patientId, { ...before, ...mine });
    return HttpResponse.json(myPatientFile(user));
  }),
  http.post('*/api/patients/:id/portal-access', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin' && user.role !== 'staff')
      return error(403, 'forbidden', 'Admins and staff only.');
    const id = String(params.id);
    const p = patients.find((x) => x.id === id);
    if (!p) return error(404, 'not_found', 'Patient not found.');
    if (patientLogins.has(id))
      return error(409, 'already_has_account', 'This patient already has a login.');
    const sent = await body(request);
    const phone = normalizePhone(sent.phone) ?? p.phone;
    if (!phone) return validation({ phone: 'Enter the mobile number for the login.' });
    // A login phone is unique across every account, as on the real server.
    const taken =
      users.some((u) => u.phone === phone) ||
      [...patientLogins.values()].some((l) => l.phone === phone);
    if (taken) return error(409, 'phone_taken', 'Mobile number is already registered');
    patientLogins.set(id, { phone, email: str(sent.email) || null, isActive: true });
    return HttpResponse.json({ id, temporaryPassword: temporaryPassword() }, { status: 201 });
  }),
  http.post('*/api/patients/:id/reset-password', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin' && user.role !== 'staff')
      return error(403, 'forbidden', 'Admins and staff only.');
    if (!patientLogins.has(String(params.id)))
      return error(409, 'no_account', 'This patient has no login yet.');
    return HttpResponse.json({ temporaryPassword: temporaryPassword() });
  }),
];

// Each person's notifications, newest first, with the titles the server uses: the demo patient
// starts with three unread and one read; the demo staff with a booking to confirm and low stock
// unread, and the checkup calls read.
const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
interface MockNotice {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, string | null>;
  readAt: string | null;
  createdAt: string;
}
let notices = new Map<string, MockNotice[]>([
  [
    'u-patient',
    [
      {
        id: 'n-4',
        type: 'appointment_confirmed',
        title: 'Appointment confirmed',
        body: 'Your appointment at MRB Optical Clinic Pasay is confirmed. See you!',
        data: { appointmentId: null },
        readAt: null,
        createdAt: hoursAgo(1),
      },
      {
        id: 'n-3',
        type: 'job_order_ready',
        title: 'Your glasses are ready',
        body: 'Your glasses are ready for pickup at MRB Optical Clinic Pasay.',
        data: { jobOrderId: null },
        readAt: null,
        createdAt: hoursAgo(5),
      },
      {
        id: 'n-2',
        type: 'appointment_reminder',
        title: 'Appointment tomorrow',
        body: 'Reminder: your appointment is tomorrow at MRB Optical Clinic Pasay.',
        data: { appointmentId: null },
        readAt: null,
        createdAt: hoursAgo(26),
      },
      {
        id: 'n-1',
        type: 'recall_due',
        title: 'Time for your eye checkup',
        body: 'Your annual eye exam is due. Book a visit in the app or call the clinic.',
        data: { recallId: null },
        readAt: hoursAgo(40),
        createdAt: hoursAgo(72),
      },
    ],
  ],
  [
    'u-staff',
    [
      {
        id: 'ns-3',
        type: 'online_booking',
        title: 'New online booking',
        body: 'Pat Patient booked Tue, Dec 15, 10:00 AM at MRB Optical Clinic Pasay. Please confirm it.',
        data: { appointmentId: null, patientId: null, branchId: 'b-pasay' },
        readAt: null,
        createdAt: hoursAgo(2),
      },
      {
        id: 'ns-2',
        type: 'low_stock',
        title: 'Low stock',
        body: 'Blue-light lens 1.56 (pair) (LN-2003) is down to 2 at MRB Optical Clinic Pasay.',
        data: { productId: 'LN-2003', branchId: 'b-pasay' },
        readAt: null,
        createdAt: hoursAgo(6),
      },
      {
        id: 'ns-1',
        type: 'recalls_due',
        title: 'Recalls to call',
        body: '3 patients are due for a checkup call on Tue, Dec 15 (1 already overdue).',
        data: { branchId: 'b-pasay', date: null, due: '3', overdue: '1' },
        readAt: hoursAgo(20),
        createdAt: hoursAgo(22),
      },
    ],
  ],
]);
const noticeSeed = structuredClone([...notices]);
const noticesOf = (userId: string) => notices.get(userId) ?? [];

const notificationHandlers = [
  http.get('*/api/me/notifications/unread-count', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    return HttpResponse.json({ count: noticesOf(user.id).filter((n) => !n.readAt).length });
  }),
  http.get('*/api/me/notifications', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const items = noticesOf(user.id);
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 50 });
  }),
  http.post('*/api/me/notifications/read-all', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const now = new Date().toISOString();
    const unread = noticesOf(user.id).filter((n) => !n.readAt);
    for (const n of unread) n.readAt = now;
    return HttpResponse.json({ updated: unread.length });
  }),
  http.post('*/api/me/notifications/:id/read', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const notice = noticesOf(user.id).find((n) => n.id === params.id);
    if (!notice) return error(404, 'not_found', 'Notification not found.');
    notice.readAt ??= new Date().toISOString();
    return HttpResponse.json(notice);
  }),
];

// Job orders as the server lists them: the demo board's, copied on first use (tests that never ask
// need not supply them), plus one for each order confirmed with a job order (JO- for its OR-
// number). Each belongs to its order's branch (a sample with no order: its patient's home
// branch). A demo one owes 500 pesos when its number is even, so both "to pay" and "Paid" show; one
// from an order owes that order's balance.
const API_JOB: Record<JobOrder['stage'], string> = {
  Ordered: 'pending',
  'In lab': 'at_lab',
  Ready: 'ready',
  'Picked up': 'released',
  Cancelled: 'cancelled',
};
// Orders, job orders and stock change together (an order takes stock and makes a job order), so
// in the browser they are saved after every change (saveMockData, called from main.tsx) and
// survive a reload: the page reloads after every code change. Job orders point at orders, so the
// three share one version: bump it to drop saved data when the seeds change. Handlers read the
// request body before finding what they change, which narrows (not closes) the gap in which
// another tab's save drops this tab's copy (forgetMockData): fine for one person testing.
const SAVED_VERSION = 'v6';
const SAVED = {
  orders: `ocula.mock.orders.${SAVED_VERSION}`,
  jobs: `ocula.mock.jobOrders.${SAVED_VERSION}`,
  products: `ocula.mock.products.${SAVED_VERSION}`,
};
let jobList: JobOrder[] | undefined;
const allJobs = () =>
  (jobList ??= readSavedListOr(SAVED.jobs, () => seededJobs.map((j) => ({ ...j }))));
const jobPatient = (j: JobOrder) => patients.find((p) => p.name === j.patient);
// A job's order: the one made with it (OR↔JO), else (sample jobs) the patient's own order that has
// no job order of its own, so Picked up on the board can open a real bill and two cards never
// share one order (as on the server). No order: paid.
const jobOrderOf = (j: JobOrder) =>
  allOrders().find((o) => o.id === j.id.replace('JO', 'OR')) ??
  allOrders().find((o) => !o.job && o.patient.fullName === j.patient);
const jobBalance = (j: JobOrder) => {
  const order = jobOrderOf(j);
  return order ? balanceOf(order) : 0;
};
const toApiJob = (j: JobOrder) => {
  const patient = jobPatient(j);
  const orderId = jobOrderOf(j)?.id ?? j.id.replace('JO', 'OR');
  return {
    id: j.id,
    code: j.id,
    status: API_JOB[j.stage],
    lab: j.repair ? REPAIR_SHOP : null,
    // Samples: ordered 2 to 5 days ago and moved a day later, by their number.
    createdAt:
      j.orderedAt ??
      `${addDays(manilaToday(), -(2 + (Number(j.id.slice(-1)) % 4)))}T10:00:00+08:00`,
    updatedAt:
      j.movedAt ?? `${addDays(manilaToday(), -(1 + (Number(j.id.slice(-1)) % 3)))}T10:00:00+08:00`,
    // Every picked-up job (sample or released here) counts as handed over today.
    releasedAt: j.stage === 'Picked up' ? `${manilaToday()}T10:00:00+08:00` : null,
    lastContactedAt: j.lastContactedOn ? `${j.lastContactedOn}T10:00:00+08:00` : null,
    contactedBy: j.contactedBy ? { id: j.contactedBy, fullName: j.contactedBy } : null,
    order: { id: orderId, code: orderId, balance: jobBalance(j) },
    patient: {
      id: patient?.id ?? j.patient,
      fullName: j.patient,
      phone: patient?.phone ?? null,
      hasAccount: Boolean(patient) && users.some((u) => u.patientId === patient?.id),
    },
  };
};

const jobOrderHandlers = [
  http.get('*/api/job-orders', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    const status = q.get('status');
    const from = q.get('releasedFrom');
    const branch = branches.find((b) => b.id === q.get('branchId'));
    const items = allJobs()
      .filter((j) => !status || API_JOB[j.stage] === status)
      .filter((j) => !branch || (jobOrderOf(j)?.branch ?? jobPatient(j)?.branch) === branch.name)
      .map(toApiJob)
      // releasedFrom: picked up on or after that Manila day; sort=releasedAt: last picked up first.
      .filter((j) => !from || (j.releasedAt !== null && manilaDayKey(j.releasedAt) >= from))
      .sort((a, b) =>
        q.get('sort') === 'releasedAt' ? (b.releasedAt ?? '').localeCompare(a.releasedAt ?? '') : 0,
      );
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 });
  }),
  http.post('*/api/job-orders/:id/contacted', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const job = allJobs().find((j) => j.id === params.id);
    if (!job) return error(404, 'not_found', 'Job order not found.');
    if (job.stage === 'Picked up' || job.stage === 'Cancelled')
      return error(409, 'invalid_status', `This job order is already ${API_JOB[job.stage]}.`);
    Object.assign(job, { lastContactedOn: manilaToday(), contactedBy: user.fullName });
    return HttpResponse.json(toApiJob(job));
  }),
  // pending → at_lab → ready (pending → ready for in-house work), as on the server.
  http.post('*/api/job-orders/:id/status', async ({ request, params }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const { status } = await body(request);
    const job = allJobs().find((j) => j.id === params.id);
    if (!job) return error(404, 'not_found', 'Job order not found.');
    const from: Record<string, JobOrder['stage'][]> = {
      at_lab: ['Ordered'],
      ready: ['Ordered', 'In lab'],
    };
    if (!from[String(status)]?.includes(job.stage))
      return error(409, 'invalid_status', `A job order that is ${API_JOB[job.stage]} can't move.`);
    job.stage = status === 'at_lab' ? 'In lab' : 'Ready';
    job.movedAt = new Date().toISOString();
    return HttpResponse.json(toApiJob(job));
  }),
  http.post('*/api/job-orders/:id/release', async ({ request, params }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const job = allJobs().find((j) => j.id === params.id);
    if (!job) return error(404, 'not_found', 'Job order not found.');
    if (job.stage !== 'Ready')
      return error(409, 'invalid_status', 'Only a job order that is ready can be released.');
    const owed = jobBalance(job);
    if (owed > 0)
      return error(
        409,
        'balance_due',
        `Collect the balance of ₱${owed.toFixed(2)} before releasing.`,
      );
    job.stage = 'Picked up';
    const order = jobOrderOf(job);
    if (order) completeIfDone(order);
    return HttpResponse.json(toApiJob(job));
  }),
];

// Products and orders as the server keeps them. Products are the demo stock (the same count at
// every branch, at a demo price per category) plus the eye exam fee. Orders start from the demo
// receipts on first use (tests replace the samples): one item each at the patient's home branch,
// half paid when Partial. New orders, payments and cancels change them for the rest of the visit.

// Each demo stock category's server category and demo price.
const KIND: Record<StockItem['category'], [string, number]> = {
  Frames: ['frame', 2500],
  Shades: ['shades', 1800],
  Lenses: ['lens', 1500],
  'Contact lenses': ['contact_lens', 1200],
  Solutions: ['solution', 350],
};
interface MockProduct {
  id: string;
  name: string;
  category: string;
  price: number;
  // On the shelf (the same at every branch here); null for what has no stock (a service).
  qty: number | null;
  reorderLevel: number;
  // false once removed; the brand, cost and frame details staff typed.
  active?: boolean;
  details?: Record<string, string | number | null>;
}
let productList: MockProduct[] | undefined;
const allProducts = () =>
  (productList ??= readSavedListOr<MockProduct>(SAVED.products, () => [
    ...stock.map((s) => {
      const [category, price] = KIND[s.category];
      // Lenses are made for each order: priced, never stocked (as the server will treat them).
      const qty = category === 'lens' ? null : s.qty;
      return { id: s.sku, name: s.item, category, price, qty, reorderLevel: s.min };
    }),
    {
      id: 'SVC-EXAM',
      name: 'Eye exam',
      category: 'service',
      price: 500,
      qty: null,
      reorderLevel: 0,
    },
    // A sample price; the clinic sets its own with Edit item.
    {
      id: 'SVC-REPAIR',
      name: 'Frame repair',
      category: 'service',
      price: 300,
      qty: null,
      reorderLevel: 0,
    },
  ]));

interface MockItem {
  productId: string;
  name: string;
  category: string;
  quantity: number;
  unitPrice: number;
  lensOptions: string[];
}
interface MockPayment {
  id: string;
  amount: number;
  method: string;
  reference: string | null;
  paidAt: string;
  receivedBy: { fullName: string };
}
interface MockOrder {
  id: string;
  patient: { id: string; fullName: string };
  branch: string;
  items: MockItem[];
  discount: number;
  discountType: string | null;
  discountReference: string | null;
  prescriptionId: string | null;
  notes: string | null;
  status: 'draft' | 'confirmed' | 'completed' | 'cancelled';
  createdAt: string;
  payments: MockPayment[];
  refunds: MockRefund[];
  cancelledAt?: string;
  job: boolean;
}
interface MockRefund {
  id: string;
  amount: number;
  method: string;
  reference: string | null;
  reason: string;
  refundedAt: string;
  refundedBy: { fullName: string };
}

// The reference each way of paying needs, as the server words it (cash needs none).
const REFERENCE_FOR: Record<string, string | null> = {
  cash: null,
  gcash: 'Enter the GCash reference number.',
  card: 'Enter the card reference number.',
  salary_deduction: 'Enter the company or employee number.',
};
const DISCOUNT_TYPES = Object.keys(DISCOUNT);
const LENS_OPTIONS = Object.keys(LENS_OPTION);

// The server's refusal of an amount past its cap (class-validator's @Max wording), or null.
const overCap = (field: string, amount: unknown) =>
  typeof amount === 'number' && amount > MAX_MONEY
    ? error(422, 'validation_failed', 'Please check the highlighted fields.', {
        [field]: `${field.split('.').pop()} must not be greater than ${MAX_MONEY}`,
      })
    : null;

// The discount fields as the server saves them: a discount sent without a type is "other", and no
// discount keeps no type and no reference; a 422 response for a type it does not know, or a
// discount below 0, past the cap or more than the items' subtotal.
function discountFrom(sent: Record<string, unknown>, items: MockItem[]) {
  const discount = Number(sent.discount ?? 0);
  const type =
    typeof sent.discountType === 'string' && sent.discountType ? sent.discountType : null;
  if (type && !DISCOUNT_TYPES.includes(type))
    return error(422, 'validation_failed', 'Please check the highlighted fields.', {
      discountType: 'Choose senior, PWD, promo or other.',
    });
  if (discount < 0)
    return error(422, 'validation_failed', 'Please check the highlighted fields.', {
      discount: 'discount must not be less than 0',
    });
  const capped = overCap('discount', discount);
  if (capped) return capped;
  if (toCentavos(discount) > items.reduce((s, i) => s + toCentavos(i.unitPrice) * i.quantity, 0))
    return error(422, 'validation_failed', 'Please check the highlighted fields.', {
      discount: 'The discount is more than the subtotal.',
    });
  return discount > 0
    ? {
        discount,
        discountType: type ?? 'other',
        discountReference: str(sent.discountReference) || null,
      }
    : { discount: 0, discountType: null, discountReference: null };
}

const payment = (id: string, amount: number, paidAt: string, by: string): MockPayment => ({
  id,
  amount,
  method: 'cash',
  reference: null,
  paidAt,
  receivedBy: { fullName: by },
});

let orderList: MockOrder[] | undefined;
const allOrders = () =>
  (orderList ??= readSavedListOr(SAVED.orders, () =>
    receipts.map((r): MockOrder => {
      const patient = patients.find((p) => p.name === r.patient);
      const day = addDays(manilaToday(), -r.ageDays);
      const paid = r.status === 'Paid' ? r.amount : r.status === 'Partial' ? r.amount / 2 : 0;
      return {
        id: r.id,
        patient: { id: patient?.id ?? r.patient, fullName: r.patient },
        branch: patient?.branch ?? '',
        items: [
          {
            productId: r.id,
            name: r.items,
            category: 'other',
            quantity: 1,
            unitPrice: r.amount,
            lensOptions: [],
          },
        ],
        discount: 0,
        discountType: null,
        discountReference: null,
        prescriptionId: null,
        notes: null,
        // Paid in full with no glasses to make: completed, as the server leaves it.
        status: paid === r.amount ? 'completed' : 'confirmed',
        createdAt: `${day}T10:00:00+08:00`,
        payments: paid ? [payment(`${r.id}-p1`, paid, `${day}T10:05:00+08:00`, 'Rica Santos')] : [],
        refunds: [],
        job: false,
      };
    }),
  ));

// Saves the orders, job orders and stock this page has loaded (browser only, after each answer).
export function saveMockData() {
  if (orderList) writeSavedList(SAVED.orders, orderList);
  if (jobList) writeSavedList(SAVED.jobs, jobList);
  if (productList) writeSavedList(SAVED.products, productList);
}

// Another tab saved newer data: load it on the next request instead of overwriting it.
export function forgetMockData() {
  orderList = jobList = productList = undefined;
}

// Tests only (after each test): puts every list the fake server changes back to its seed, so no
// test depends on what an earlier one did.
const branchSeed = [...branches];
const patientSeed = [...patients];
// Copies, not the same objects: a password change or account edit changes a user in place.
const userSeed = structuredClone(users);
export function resetMockData() {
  forgetMockData();
  auditList = hoursList = savedDayList = undefined;
  examList = recallList = null;
  outsideList = [];
  visits = [...agenda];
  changeList = [];
  clinicSettings = DEFAULT_SETTINGS;
  companies = structuredClone(companySeed);
  patientCompany = new Map(patientCompanySeed);
  notices = new Map(structuredClone(noticeSeed));
  movements.length = 0;
  for (const map of [challenges, fieldVisits, stored, patientEdits, patientLogins]) map.clear();
  branches.splice(0, Infinity, ...branchSeed);
  patients.splice(0, Infinity, ...patientSeed);
  users.splice(0, Infinity, ...structuredClone(userSeed));
}

const subtotalOf = (o: MockOrder) => o.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
const totalOf = (o: MockOrder) => Math.max(0, subtotalOf(o) - o.discount);
const refundedOf = (o: MockOrder) => o.refunds.reduce((sum, r) => sum + r.amount, 0);
// What was kept: paid less refunded (the server's amountPaid).
const paidOf = (o: MockOrder) => o.payments.reduce((sum, p) => sum + p.amount, 0) - refundedOf(o);
const balanceOf = (o: MockOrder) => (o.status === 'confirmed' ? totalOf(o) - paidOf(o) : 0);

// The order's job order as the order carries it: where the glasses are.
const toOrderJob = (o: MockOrder) => {
  const job = allJobs().find((j) => j.id === o.id.replace('OR', 'JO'));
  return { status: API_JOB[job?.stage ?? 'Ordered'] };
};
const toApiOrder = (o: MockOrder) => ({
  id: o.id,
  code: o.id,
  status: o.status,
  createdAt: o.createdAt,
  patient: o.patient,
  branch: { id: branches.find((b) => b.name === o.branch)?.id ?? '' },
  prescriptionId: o.prescriptionId,
  notes: o.notes,
  items: o.items.map((i) => ({
    product: i.productId ? { name: i.name, category: i.category } : null,
    description: i.productId ? null : i.name,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
    lineTotal: i.unitPrice * i.quantity,
    lensOptions: i.lensOptions,
  })),
  subtotal: subtotalOf(o),
  discount: o.discount,
  discountType: o.discountType,
  discountReference: o.discountReference,
  total: totalOf(o),
  amountPaid: paidOf(o),
  refunded: refundedOf(o),
  balance: balanceOf(o),
  payments: o.payments,
  refunds: o.refunds,
  cancelledAt: o.cancelledAt ?? null,
  jobOrder: o.job ? toOrderJob(o) : null,
});

const find = (id: unknown) => allOrders().find((o) => o.id === id);

// As the server lists them: newest first.
const newestFirst = (orders: MockOrder[]) =>
  [...orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

// Paid in full, and its glasses (if any) picked up: the order is completed, as on the server.
const completeIfDone = (o: MockOrder) => {
  const job = allJobs().find((j) => j.id === o.id.replace('OR', 'JO'));
  if (o.status === 'confirmed' && balanceOf(o) === 0 && (!o.job || job?.stage === 'Picked up'))
    o.status = 'completed';
};

// The items sent, priced from the products; a 422 response when the list is empty, names an
// unknown product or one product twice, or has a typed price past the cap.
function itemsFrom(sent: unknown): MockItem[] | Response {
  const list = Array.isArray(sent)
    ? (sent as {
        productId?: unknown;
        quantity?: unknown;
        lensOptions?: unknown;
        description?: unknown;
        unitPrice?: unknown;
      }[])
    : [];
  if (list.length === 0)
    return error(422, 'validation_failed', 'Add at least one item.', {
      items: 'Add at least one item.',
    });
  const capped = list.map((i, n) => overCap(`items.${n}.unitPrice`, i.unitPrice)).find(Boolean);
  if (capped) return capped;
  const ids = list.map((i) => i.productId).filter((id) => id != null);
  if (new Set(ids).size !== ids.length)
    return error(422, 'validation_failed', 'Please check the highlighted fields.', {
      items: 'List each product once and set its quantity.',
    });
  const items = list.map((i) => {
    // A line typed in Others: what was done and its amount; a service, no stock.
    if (typeof i.description === 'string')
      return (
        i.description.trim().length >= 3 &&
        typeof i.unitPrice === 'number' &&
        i.unitPrice > 0 && {
          productId: '',
          name: i.description.trim(),
          category: 'service',
          quantity: Number(i.quantity),
          unitPrice: i.unitPrice,
          lensOptions: [],
        }
      );
    const p = allProducts().find((x) => x.id === i.productId);
    return (
      p && {
        productId: p.id,
        name: p.name,
        category: p.category,
        quantity: Number(i.quantity),
        unitPrice: p.price,
        lensOptions: Array.isArray(i.lensOptions) ? i.lensOptions.map(String) : [],
      }
    );
  });
  if (!items.every(Boolean))
    return error(422, 'validation_failed', 'A product was not found, or a typed line is empty.');
  // Lens options go on lens items only, from the server's list.
  const badOptions = (items as MockItem[]).some(
    (i) =>
      i.lensOptions.length > 0 &&
      (i.category !== 'lens' || i.lensOptions.some((o) => !LENS_OPTIONS.includes(o))),
  );
  return badOptions
    ? error(422, 'validation_failed', 'Please check the highlighted fields.', {
        items: 'Lens options go on lens items only.',
      })
    : (items as MockItem[]);
}

// A stock row as the server sends it, for a product at a branch.
const stockRowOf = (p: MockProduct, b: (typeof branches)[number]) => ({
  product: {
    id: p.id,
    sku: p.id,
    name: p.name,
    category: p.category,
    brand: null,
    price: p.price,
    isActive: true,
  },
  branch: { id: b.id, code: b.code, name: b.name },
  quantity: p.qty ?? 0,
  reorderLevel: p.reorderLevel,
  isLow: (p.qty ?? 0) <= p.reorderLevel,
});

// Every stock change, newest last, as GET /inventory/movements lists them (this visit only).
interface MockMovement {
  id: string;
  type: string;
  quantityChange: number;
  reason: string | null;
  productId: string;
  branchId: string;
  createdBy: { fullName: string } | null;
  createdAt: string;
}
const movements: MockMovement[] = [];
const moved = (
  type: string,
  productId: string,
  branchId: string,
  quantityChange: number,
  reason: string | null,
  by: { fullName: string } | null,
) =>
  movements.push({
    id: `mv-${movements.length + 1}`,
    type,
    quantityChange,
    reason,
    productId,
    branchId,
    createdBy: by && { fullName: by.fullName },
    createdAt: new Date().toISOString(),
  });
const branchIdOf = (name: string) => branches.find((b) => b.name === name)?.id ?? '';

// The product and branch of a stock change, or the server's refusal. shortcut: one shelf count per
// product shared by every branch (a transfer only checks there is enough); keep a count per branch
// if a demo needs transfers to show.
async function stockChange(request: Request) {
  const user = authedUser(request);
  if (!user) return unauthorized();
  const sent = await body(request);
  const p = allProducts().find((x) => x.id === sent.productId);
  const b = branches.find((x) => x.id === (sent.branchId ?? sent.fromBranchId));
  if (!p || !b) return error(404, 'not_found', 'Product or branch not found.');
  if (p.qty === null) return error(409, 'not_stocked', 'Services have no stock.');
  return { sent, p, b, user };
}
const notEnough = (p: MockProduct) =>
  error(409, 'insufficient_stock', `Not enough stock. Only ${p.qty} left at this branch.`);
const wholeOr = (v: unknown, min: number, field: string, message: string) =>
  Number.isInteger(v) && (v as number) >= min
    ? null
    : error(422, 'validation_failed', 'Please check the highlighted fields.', { [field]: message });

const inventoryChangeHandlers = [
  http.post('*/api/inventory/receive', async ({ request }) => {
    await wait();
    const c = await stockChange(request);
    if (c instanceof Response) return c;
    const bad = wholeOr(c.sent.quantity, 1, 'quantity', 'Enter a whole number.');
    if (bad) return bad;
    c.p.qty = (c.p.qty ?? 0) + (c.sent.quantity as number);
    moved('receive', c.p.id, c.b.id, c.sent.quantity as number, str(c.sent.reason) || null, c.user);
    return HttpResponse.json(stockRowOf(c.p, c.b));
  }),
  http.post('*/api/inventory/adjust', async ({ request }) => {
    await wait();
    const c = await stockChange(request);
    if (c instanceof Response) return c;
    const change = c.sent.quantityChange;
    if (!Number.isInteger(change) || change === 0)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', {
        quantityChange: 'Enter a change other than 0.',
      });
    if (str(c.sent.reason).length < 3)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', {
        reason: 'Say why the stock changed.',
      });
    if ((c.p.qty ?? 0) + (change as number) < 0) return notEnough(c.p);
    c.p.qty = (c.p.qty ?? 0) + (change as number);
    moved('adjustment', c.p.id, c.b.id, change as number, str(c.sent.reason), c.user);
    return HttpResponse.json(stockRowOf(c.p, c.b));
  }),
  http.post('*/api/inventory/transfer', async ({ request }) => {
    await wait();
    const c = await stockChange(request);
    if (c instanceof Response) return c;
    const to = branches.find((x) => x.id === c.sent.toBranchId);
    if (!to || to.id === c.b.id)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', {
        toBranchId: 'Choose a different branch.',
      });
    const bad = wholeOr(c.sent.quantity, 1, 'quantity', 'Enter a whole number.');
    if (bad) return bad;
    if ((c.sent.quantity as number) > (c.p.qty ?? 0)) return notEnough(c.p);
    const n = c.sent.quantity as number;
    moved('transfer_out', c.p.id, c.b.id, -n, str(c.sent.reason) || null, c.user);
    moved('transfer_in', c.p.id, to.id, n, str(c.sent.reason) || null, c.user);
    return HttpResponse.json({ from: stockRowOf(c.p, c.b), to: stockRowOf(c.p, to) });
  }),
  http.put('*/api/inventory/reorder-level', async ({ request }) => {
    await wait();
    const c = await stockChange(request);
    if (c instanceof Response) return c;
    const level = c.sent.reorderLevel;
    if (!Number.isInteger(level) || (level as number) < 0 || (level as number) > 1000)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', {
        reorderLevel: 'Enter a whole number from 0 to 1,000.',
      });
    c.p.reorderLevel = level as number;
    return HttpResponse.json(stockRowOf(c.p, c.b));
  }),
];

// The brand, cost and frame details sent for a product (those not sent are left out).
const FRAME_KEYS = ['frameModel', 'frameColor', 'frameSize', 'frameMaterial', 'frameShape'];
const detailsOf = (sent: Record<string, unknown>) =>
  Object.fromEntries(
    ['brand', 'cost', ...FRAME_KEYS]
      .filter((k) => sent[k] !== undefined)
      .map((k) => [k, sent[k] as string | number | null]),
  );

// The buying cost is the admin's and optometrists'; the server refuses it from staff.
const costRefused = (role: string, sent: Record<string, unknown>) =>
  role === 'staff' && sent.cost !== undefined
    ? validation({ cost: 'Only the admin or an optometrist can set the cost.' })
    : null;

const productHandlers = [
  ...inventoryChangeHandlers,
  // A new item (admin, staff, doctors). Lenses and services have no stock; the rest start with
  // none until received.
  http.post('*/api/products', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const sent = await body(request);
    const refused = costRefused(user.role, sent);
    if (refused) return refused;
    const sku = str(sent.sku).toUpperCase();
    const invalid = validate({
      sku:
        !/^[A-Z0-9-]{2,40}$/.test(sku) && 'Use 2–40 letters, numbers or dashes, e.g. FR-RB-2140.',
      name: str(sent.name).length < 2 && 'Enter the name.',
      price: !(typeof sent.price === 'number' && sent.price >= 0) && 'Enter the price.',
    });
    if (invalid) return invalid;
    if (allProducts().some((p) => p.id === sku))
      return error(409, 'sku_taken', 'Another product already uses this SKU.');
    const category = String(sent.category);
    const product = {
      id: sku,
      name: [str(sent.brand), str(sent.name)].filter(Boolean).join(' '),
      category,
      price: sent.price as number,
      qty: category === 'lens' || category === 'service' ? null : 0,
      reorderLevel: 3,
    };
    allProducts().push({ ...product, details: detailsOf(sent) });
    return HttpResponse.json(
      { id: product.id, sku, name: product.name, category },
      { status: 201 },
    );
  }),
  // One product, as its edit window reads it; the cost only for admins and doctors.
  http.get('*/api/products/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const p = allProducts().find((x) => x.id === params.id);
    if (!p) return error(404, 'not_found', 'Product not found.');
    const d = p.details ?? {};
    const framed = p.category === 'frame' || p.category === 'shades';
    return HttpResponse.json({
      id: p.id,
      sku: p.id,
      name: p.name,
      category: p.category,
      brand: d.brand ?? null,
      price: p.price,
      ...(user.role !== 'staff' && { cost: d.cost ?? null }),
      isActive: p.active !== false,
      frame: framed
        ? Object.fromEntries(FRAME_KEYS.map((k) => [k, (d[k] as string | null) ?? null]))
        : null,
    });
  }),
  // Changes to a product (its category stays); isActive false removes it.
  http.patch('*/api/products/:id', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const sent = await body(request);
    const refused = costRefused(user.role, sent);
    if (refused) return refused;
    const p = allProducts().find((x) => x.id === params.id);
    if (!p) return error(404, 'not_found', 'Product not found.');
    const sku = sent.sku === undefined ? p.id : str(sent.sku).toUpperCase();
    if (sku !== p.id && allProducts().some((x) => x.id === sku))
      return error(409, 'sku_taken', 'Another product already uses this SKU.');
    if (typeof sent.isActive === 'boolean') p.active = sent.isActive;
    if (sent.name !== undefined) p.name = str(sent.name);
    if (typeof sent.price === 'number') p.price = sent.price;
    p.details = { ...p.details, ...detailsOf(sent) };
    return HttpResponse.json({ id: p.id });
  }),
  // A product's (or a branch's) stock history, newest first.
  http.get('*/api/inventory/movements', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    const items = movements
      .filter((m) => !q.get('branchId') || m.branchId === q.get('branchId'))
      .filter((m) => !q.get('productId') || m.productId === q.get('productId'))
      .reverse()
      .map(({ productId, branchId, ...m }) => {
        const p = allProducts().find((x) => x.id === productId);
        const b = branches.find((x) => x.id === branchId);
        return {
          ...m,
          orderId: null,
          product: { id: productId, sku: productId, name: p?.name ?? '' },
          branch: b && { id: b.id, code: b.code, name: b.name },
        };
      });
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 50 });
  }),
  // Each stocked product at each branch you work at (or the one asked), by name; services and
  // lenses have none.
  http.get('*/api/inventory', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const q = new URL(request.url).searchParams;
    const at = branches.filter(
      (b) =>
        (!q.get('branchId') || b.id === q.get('branchId')) &&
        (user.role === 'admin' || user.branchIds.includes(b.id)),
    );
    const items = allProducts()
      .filter((p) => p.qty !== null && (!q.get('category') || p.category === q.get('category')))
      .filter((p) => q.get('isActive') !== 'true' || p.active !== false)
      .filter((p) => matchesSearch(q.get('search') ?? '', p.name, p.id))
      .flatMap((p) => at.map((b) => stockRowOf(p, b)))
      .filter((row) => q.get('lowStock') !== 'true' || row.isLow)
      .sort((a, b) => a.product.name.localeCompare(b.product.name));
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 });
  }),
  http.get('*/api/products', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    const category = q.get('category');
    const pageSize = Number(q.get('pageSize')) || 20;
    const items = allProducts()
      .filter(
        (p) =>
          (q.get('isActive') !== 'true' || p.active !== false) &&
          (!category || p.category === category) &&
          matchesSearch(q.get('search') ?? '', p.name, p.id),
      )
      .slice(0, pageSize)
      .map((p) => ({
        id: p.id,
        name: p.name,
        brand: null,
        category: p.category,
        price: p.price,
        stocked: p.qty !== null,
        stock:
          p.qty === null ? [] : branches.map((b) => ({ branch: { id: b.id }, quantity: p.qty })),
      }));
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize });
  }),
];

const orderHandlers = [
  ...productHandlers,
  // The patient's own orders, without drafts, notes or who took each payment (as on the server).
  http.get('*/api/me/orders', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const mine = newestFirst(allOrders())
      .filter((o) => o.patient.id === user.patientId && o.status !== 'draft')
      .map((o) => {
        const view = toApiOrder({ ...o, notes: null });
        return {
          ...view,
          payments: view.payments.map((p) => ({ ...p, receivedBy: undefined })),
          refunds: view.refunds.map((r) => ({ ...r, refundedBy: undefined })),
        };
      });
    return HttpResponse.json(mine);
  }),
  http.get('*/api/orders/:id', async ({ request, params }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const order = find(params.id);
    return order
      ? HttpResponse.json(toApiOrder(order))
      : error(404, 'not_found', 'Order not found.');
  }),
  http.get('*/api/orders', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    const branch = branches.find((b) => b.id === q.get('branchId'));
    const from = q.get('from');
    const to = q.get('to');
    // The order number, as the server reads it: OR-000123, OR123 or 123.
    const orderNo = q.get('search')?.replace(/\D/g, '');
    const patientId = q.get('patientId');
    const items = newestFirst(allOrders())
      .filter((o) => !branch || o.branch === branch.name)
      .filter((o) => !patientId || o.patient.id === patientId)
      .filter((o) => !q.get('status') || o.status === q.get('status'))
      .filter((o) => !orderNo || Number(o.id.replace(/\D/g, '')) === Number(orderNo))
      .filter(
        (o) => q.get('withBalance') !== 'true' || (o.status === 'confirmed' && balanceOf(o) > 0),
      )
      // paid=true: confirmed or completed with nothing owed; paid=false: still owing.
      .filter((o) => {
        const paid = q.get('paid');
        if (paid === null) return true;
        const done = (o.status === 'confirmed' || o.status === 'completed') && balanceOf(o) === 0;
        return paid === 'true' ? done : o.status === 'confirmed' && balanceOf(o) > 0;
      })
      .filter((o) => !from || manilaDayKey(o.createdAt) >= from)
      .filter((o) => !to || manilaDayKey(o.createdAt) <= to)
      .map(toApiOrder);
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 });
  }),
  http.post('*/api/orders', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const sent = await body(request);
    const items = itemsFrom(sent.items);
    if (items instanceof Response) return items;
    const discount = discountFrom(sent, items);
    if (discount instanceof Response) return discount;
    const patient = patients.find((p) => p.id === sent.patientId);
    const branch = branches.find((b) => b.id === sent.branchId);
    if (!patient || !branch) return error(422, 'validation_failed', 'Choose the patient.');
    const order: MockOrder = {
      id: formatDocNo('OR', 9000 + allOrders().length),
      patient: { id: patient.id, fullName: patient.name },
      branch: branch.name,
      items,
      ...discount,
      prescriptionId: typeof sent.prescriptionId === 'string' ? sent.prescriptionId : null,
      notes: typeof sent.notes === 'string' ? sent.notes : null,
      status: 'draft',
      createdAt: new Date().toISOString(),
      payments: [],
      refunds: [],
      job: false,
    };
    allOrders().push(order);
    return HttpResponse.json(toApiOrder(order), { status: 201 });
  }),
  http.patch('*/api/orders/:id', async ({ request, params }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const sent = await body(request);
    const order = find(params.id);
    if (!order) return error(404, 'not_found', 'Order not found.');
    if (order.status !== 'draft') return error(409, 'order_not_draft', 'Only a draft can change.');
    const items = itemsFrom(sent.items);
    if (items instanceof Response) return items;
    const discount = discountFrom(sent, items);
    if (discount instanceof Response) return discount;
    Object.assign(order, {
      items,
      ...discount,
      notes: typeof sent.notes === 'string' ? sent.notes : null,
    });
    return HttpResponse.json(toApiOrder(order));
  }),
  // Takes the stock: a product with fewer on the shelf than ordered refuses the whole order.
  http.post('*/api/orders/:id/confirm', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const sent = await body(request);
    const order = find(params.id);
    if (!order) return error(404, 'not_found', 'Order not found.');
    if (order.status !== 'draft') return error(409, 'order_not_draft', 'Only a draft can change.');
    // Lines of one product add up: the server takes them off the shelf one by one.
    const wanted = new Map<string, number>();
    const short = order.items.find((i) => {
      const p = allProducts().find((x) => x.id === i.productId);
      wanted.set(i.productId, (wanted.get(i.productId) ?? 0) + i.quantity);
      return p?.qty != null && p.qty < (wanted.get(i.productId) ?? 0);
    });
    if (short) return error(409, 'insufficient_stock', `Not enough ${short.name} in stock.`);
    for (const i of order.items) {
      const p = allProducts().find((x) => x.id === i.productId);
      if (p?.qty == null) continue;
      p.qty -= i.quantity;
      moved('sale', p.id, branchIdOf(order.branch), -i.quantity, order.id, user);
    }
    Object.assign(order, { status: 'confirmed', job: sent.createJobOrder === true });
    if (order.job) {
      allJobs().push({
        id: order.id.replace('OR', 'JO'),
        patient: order.patient.fullName,
        item: order.items.map((i) => i.name).join(', '),
        stage: 'Ordered',
        orderedAt: new Date().toISOString(),
        movedAt: new Date().toISOString(),
        ...(sent.lab === REPAIR_SHOP && { repair: true }),
      });
    }
    return HttpResponse.json(toApiOrder(order));
  }),
  http.post('*/api/orders/:id/payments', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const { amount, method, reference } = await body(request);
    const order = find(params.id);
    if (!order) return error(404, 'not_found', 'Order not found.');
    const ref = typeof reference === 'string' ? reference.trim() : '';
    const fields: Record<string, string> = {};
    if (typeof amount !== 'number' || !(amount > 0)) fields.amount = 'Enter an amount above 0.';
    else if (amount > MAX_MONEY) fields.amount = `amount must not be greater than ${MAX_MONEY}`;
    const needs = REFERENCE_FOR[String(method)];
    if (needs === undefined) fields.method = 'Choose cash, GCash, card or salary deduction.';
    else if (needs && !ref) fields.reference = needs;
    if (Object.keys(fields).length)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', fields);
    if (order.status === 'draft')
      return error(409, 'order_not_confirmed', 'Confirm the order before taking payments.');
    if (order.status === 'cancelled')
      return error(409, 'invalid_status', 'This order was cancelled.');
    if (toCentavos(amount as number) > toCentavos(balanceOf(order)))
      return error(409, 'overpayment', 'This is more than the balance.');
    order.payments.push({
      ...payment(
        `${order.id}-p${order.payments.length + 1}`,
        amount as number,
        new Date().toISOString(),
        user.fullName,
      ),
      method: String(method),
      reference: ref || null,
    });
    completeIfDone(order);
    return HttpResponse.json(toApiOrder(order), { status: 201 });
  }),
  http.post('*/api/orders/:id/cancel', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const sent = await body(request);
    const order = find(params.id);
    if (!order) return error(404, 'not_found', 'Order not found.');
    if (order.status !== 'draft' && order.status !== 'confirmed')
      return error(409, 'invalid_status', `A ${order.status} order can't be cancelled.`);
    const kept = paidOf(order);
    const refundMethod = typeof sent.refundMethod === 'string' ? sent.refundMethod : null;
    const refundReference = str(sent.refundReference) || null;
    if (kept > 0 && !refundMethod)
      return error(
        409,
        'has_payments',
        `₱${kept.toFixed(2)} was paid. Refund it first, or send refundMethod to refund and cancel in one step.`,
      );
    if (kept > 0 && refundMethod && REFERENCE_FOR[refundMethod] && !refundReference)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', {
        refundReference: REFERENCE_FOR[refundMethod]!,
      });
    const job = allJobs().find((j) => j.id === order.id.replace('OR', 'JO'));
    if (job?.stage === 'Picked up')
      return error(409, 'job_released', 'The glasses were already released.');
    if (kept > 0 && refundMethod)
      order.refunds.push(
        refundOf(order, kept, refundMethod, refundReference, str(sent.reason), user),
      );
    // A confirmed order's stock goes back, and its glasses leave the board.
    if (order.status === 'confirmed')
      for (const i of order.items) {
        const p = allProducts().find((x) => x.id === i.productId);
        if (p?.qty == null) continue;
        p.qty += i.quantity;
        moved('return', p.id, branchIdOf(order.branch), i.quantity, order.id, user);
      }
    if (job) job.stage = 'Cancelled';
    order.status = 'cancelled';
    order.cancelledAt = new Date().toISOString();
    return HttpResponse.json(toApiOrder(order));
  }),
  // Money given back on a confirmed order, up to what was kept.
  http.post('*/api/orders/:id/refunds', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const { amount, method, reference, reason } = await body(request);
    const order = find(params.id);
    if (!order) return error(404, 'not_found', 'Order not found.');
    const ref = str(reference);
    const fields: Record<string, string> = {};
    if (typeof amount !== 'number' || !(amount > 0)) fields.amount = 'Enter an amount above 0.';
    const needs = REFERENCE_FOR[String(method)];
    if (needs === undefined) fields.method = 'Choose how the money goes back.';
    else if (needs && !ref) fields.reference = needs;
    if (str(reason).length < 3) fields.reason = 'Say why the money is given back.';
    if (Object.keys(fields).length)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', fields);
    if (order.status !== 'confirmed')
      return error(
        409,
        'invalid_status',
        order.status === 'draft'
          ? 'A draft has no payments to refund.'
          : `A ${order.status} order can't be refunded.`,
      );
    if (toCentavos(amount as number) > toCentavos(paidOf(order)))
      return error(409, 'refund_too_large', `Only ₱${paidOf(order).toFixed(2)} was paid.`);
    order.refunds.push(
      refundOf(order, amount as number, String(method), ref || null, str(reason), user),
    );
    return HttpResponse.json(toApiOrder(order), { status: 201 });
  }),
];

function refundOf(
  order: MockOrder,
  amount: number,
  method: string,
  reference: string | null,
  reason: string,
  user: { fullName: string },
): MockRefund {
  return {
    id: `${order.id}-r${order.refunds.length + 1}`,
    amount,
    method,
    reference,
    reason,
    refundedAt: new Date().toISOString(),
    refundedBy: { fullName: user.fullName },
  };
}

// GET /reports/revenue as the server sends it (backend/src/reports/revenue.service.ts), with one
// demo day for any branch and date: admin, staff and doctors (their own branches); patients get
// 403, another branch 403 branch_forbidden, a future day 422.
// shortcut: the same fixed day, not worked out from the fake orders; build it from them if a test
// or a demo needs today's real numbers.

const item = (
  productId: string,
  name: string,
  category: RevenueReport['items'][number]['category'],
  quantity: number,
  unitPrice: number,
) => ({ productId, name, category, quantity, unitPrice, amount: quantity * unitPrice });

const DEMO_DAY: Omit<
  RevenueReport,
  'reportNo' | 'branch' | 'date' | 'generatedAt' | 'generatedBy'
> = {
  sales: {
    gross: 13000,
    discounts: 500,
    net: 12500,
    orders: 10,
    cancelled: { count: 1, amount: 1800 },
    refunds: { count: 0, amount: 0 },
  },
  items: [
    item('fr-ca12', 'Classic Acetate CA-12', 'frame', 3, 800),
    item('fr-tl05', 'Titan Lite TL-05', 'frame', 2, 1200),
    item('fr-kf3', 'Kids Flex KF-3', 'frame', 1, 600),
    item('ln-prog', 'Progressive, multicoat', 'lens', 1, 2200),
    item('ln-svar', 'Single vision, anti-radiation', 'lens', 2, 900),
    item('ln-svph', 'Single vision, photochromic', 'lens', 1, 800),
    item('cl-mon6', 'Monthly clear, box of 6', 'contact_lens', 2, 600),
    item('sv-exam', 'Comprehensive eye exam', 'service', 4, 200),
    item('so-mp360', 'Multipurpose solution 360 ml', 'solution', 3, 150),
    item('ac-case', 'Hard case', 'accessory', 3, 80),
    item('ac-cloth', 'Microfiber lens cloth', 'accessory', 2, 55),
  ],
  discountsByType: [
    { type: 'senior', count: 1, amount: 300 },
    { type: 'pwd', count: 0, amount: 0 },
    { type: 'promo', count: 1, amount: 200 },
    { type: 'other', count: 0, amount: 0 },
  ],
  collections: {
    total: 9800,
    count: 8,
    byMethod: [
      { method: 'cash', count: 5, amount: 5800 },
      { method: 'gcash', count: 2, amount: 3000 },
      { method: 'card', count: 1, amount: 1000 },
      { method: 'salary_deduction', count: 0, amount: 0 },
    ],
  },
  receivables: {
    opening: 18600,
    newCredit: 4200,
    collectedOnEarlier: 1500,
    closing: 21300,
    aging: { current: 15900, days31to60: 3400, days61to90: 1200, over90: 800 },
  },
};

// Saved days (this visit only): the last three days at each branch, as the nightly job saves them,
// the day before yesterday already checked. Saving again clears the check, as on the server.
interface MockSavedDay {
  id: string;
  date: string;
  branch: { id: string; code: string; name: string };
  checkedBy: { id: string; fullName: string } | null;
  checkedAt: string | null;
}
let savedDayList: MockSavedDay[] | undefined;
const allSavedDays = () =>
  (savedDayList ??= branches.flatMap((b) =>
    [1, 2, 3].map((ago) => ({
      id: `eod-${b.code}-${ago}`,
      date: addDays(manilaToday(), -ago),
      branch: { id: b.id, code: b.code, name: b.name },
      checkedBy: ago === 2 ? { id: 'u-staff', fullName: 'Sam Staff' } : null,
      checkedAt: ago === 2 ? `${addDays(manilaToday(), -2)}T18:10:00+08:00` : null,
    })),
  ));

const reportHandlers = [
  http.get('*/api/reports/eod', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const q = new URL(request.url).searchParams;
    const from = q.get('from') ?? '0000-00-00';
    const to = q.get('to') ?? '9999-99-99';
    return HttpResponse.json(
      allSavedDays()
        .filter(
          (d) =>
            (!q.get('branchId') || d.branch.id === q.get('branchId')) &&
            d.date >= from &&
            d.date <= to,
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    );
  }),
  http.post('*/api/reports/eod', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role !== 'admin' && user.role !== 'staff')
      return error(403, 'forbidden', 'Admins and staff only.');
    const b = await body(request);
    const branch = branches.find((x) => x.id === b.branchId);
    if (!branch) return validation({ branchId: 'Choose a branch.' });
    const date = str(b.date) || manilaToday();
    if (date > manilaToday())
      return error(422, 'validation_failed', 'Please check the highlighted fields.', {
        date: 'Choose today or an earlier day.',
      });
    if (user.role !== 'admin' && !user.branchIds.includes(branch.id))
      return error(403, 'branch_forbidden', 'You do not work at this branch.');
    // A re-save (the 9 PM job included) keeps the day's check, as on the server.
    const before = allSavedDays().find((d) => d.branch.id === branch.id && d.date === date);
    const day: MockSavedDay = {
      id: `eod-${branch.code}-${date}`,
      date,
      branch: { id: branch.id, code: branch.code, name: branch.name },
      checkedBy: before?.checkedBy ?? null,
      checkedAt: before?.checkedAt ?? null,
    };
    savedDayList = [
      ...allSavedDays().filter((d) => !(d.branch.id === branch.id && d.date === date)),
      day,
    ];
    return HttpResponse.json(day, { status: 201 });
  }),
  http.post('*/api/reports/eod/:id/check', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic only.');
    const day = allSavedDays().find((d) => d.id === params.id);
    if (!day) return error(404, 'not_found', 'Report not found.');
    Object.assign(day, {
      checkedBy: { id: user.id, fullName: user.fullName },
      checkedAt: new Date().toISOString(),
    });
    return HttpResponse.json(day);
  }),
  http.get('*/api/reports/revenue', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const q = new URL(request.url).searchParams;
    const branch = branches.find((b) => b.id === q.get('branchId'));
    if (!branch) return error(404, 'not_found', 'Branch not found.');
    if (user.role !== 'admin' && !user.branchIds.includes(branch.id))
      return error(403, 'branch_forbidden', 'You do not work at this branch.');
    const date = q.get('date') ?? manilaToday();
    if (date > manilaToday())
      return error(422, 'validation_failed', 'Please check the highlighted fields.', {
        date: 'Choose today or an earlier day.',
      });
    const report: RevenueReport = {
      reportNo: `EOD-${branch.code}-${date.replaceAll('-', '')}`,
      branch: { id: branch.id, code: branch.code, name: branch.name },
      date,
      generatedAt: new Date().toISOString(),
      generatedBy: user.fullName,
      ...DEMO_DAY,
    };
    return HttpResponse.json(report);
  }),
];

// The clinic's accounts (admin only), as GET/POST/PATCH /users and their reset-password: the
// demo logins themselves, so a new account can sign in with its one-time password. shortcut: a
// seeded account's edits other than its password last for this visit only.
const STAFF_ROLES: readonly string[] = ['admin', 'staff', 'optometrist'];
const toApiStaff = (u: MockUser) => ({
  id: u.id,
  email: u.email,
  phone: u.phone,
  fullName: u.fullName,
  role: u.role,
  isActive: u.isActive !== false,
  mustChangePassword: u.mustChangePassword,
  lastLoginAt: u.lastLoginAt ?? null,
  createdAt: '2026-11-01T09:00:00+08:00',
  branches: branches
    .filter((b) => u.branchIds.includes(b.id))
    .map(({ id, code, name }) => ({ id, code, name })),
});
const adminOnly = (request: Request) => {
  const me = authedUser(request);
  if (!me) return { refused: unauthorized() };
  if (me.role !== 'admin') return { refused: error(403, 'forbidden', 'Admins only.') };
  return { me };
};
// The checks POST and PATCH share; `self` is the account being changed (its own email and phone
// are not "taken").
const staffInvalid = (b: Record<string, unknown>, partial: boolean, self?: MockUser) => {
  const has = (key: string) => !partial || key in b;
  const email = str(b.email).toLowerCase();
  const phone = normalizePhone(b.phone);
  const ids = Array.isArray(b.branchIds) ? b.branchIds : [];
  const invalid = validate({
    fullName: has('fullName') && !str(b.fullName) && 'Enter the full name.',
    email: has('email') && !/^\S+@\S+\.\S+$/.test(email) && 'Enter a valid email address.',
    phone: has('phone') && !phone && 'Enter a valid mobile number.',
    role:
      has('role') &&
      b.role !== 'staff' &&
      b.role !== 'optometrist' &&
      'Choose staff or optometrist.',
    branchIds:
      has('branchIds') &&
      (ids.length === 0 || !ids.every((id) => branches.some((x) => x.id === id))) &&
      'Choose at least one branch.',
  });
  if (invalid) return invalid;
  const others = users.filter((u) => u !== self);
  if (has('email') && others.some((u) => u.email === email))
    return error(409, 'email_taken', 'An account with this email already exists.');
  if (has('phone') && others.some((u) => u.phone === phone))
    return error(409, 'phone_taken', 'An account with this mobile number already exists.');
  return null;
};
const staffAccount = (id: unknown) =>
  users.find((u) => u.id === id && STAFF_ROLES.includes(u.role));

const userHandlers = [
  http.get('*/api/users', async ({ request }) => {
    await wait();
    const { refused } = adminOnly(request);
    if (refused) return refused;
    const q = new URL(request.url).searchParams;
    const role = q.get('role');
    const items = users
      .filter((u) => STAFF_ROLES.includes(u.role) && (!role || u.role === role))
      .filter((u) => matchesSearch(q.get('search') ?? '', u.fullName, u.email ?? '', u.phone ?? ''))
      .map(toApiStaff);
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 });
  }),
  http.post('*/api/users', async ({ request }) => {
    await wait();
    const { refused } = adminOnly(request);
    if (refused) return refused;
    const b = await body(request);
    const invalid = staffInvalid(b, false);
    if (invalid) return invalid;
    const password = temporaryPassword();
    const user: MockUser = {
      id: `u-${randomId()}`,
      email: str(b.email).toLowerCase(),
      phone: normalizePhone(b.phone),
      password,
      fullName: str(b.fullName),
      role: b.role as MockUser['role'],
      // As on the server: the clinic settings decide it for a new account.
      mustChangePassword: clinicSettings.forcePasswordChange,
      branchIds: b.branchIds as string[],
    };
    addRegisteredUser(user);
    return HttpResponse.json(
      { user: toApiStaff(user), temporaryPassword: password },
      { status: 201 },
    );
  }),
  http.patch('*/api/users/:id', async ({ request, params }) => {
    await wait();
    const { me, refused } = adminOnly(request);
    if (refused) return refused;
    const user = staffAccount(params.id);
    if (!user) return error(404, 'not_found', 'User not found.');
    const b = await body(request);
    if (user.role === 'admin' && ('role' in b || b.isActive === false || 'branchIds' in b))
      return error(
        403,
        'admin_protected',
        'The admin account can only have its name, email and phone changed.',
      );
    if (user.id === me.id && b.isActive === false)
      return error(403, 'cannot_disable_self', 'You cannot disable your own account.');
    const invalid = staffInvalid(b, true, user);
    if (invalid) return invalid;
    if ('fullName' in b) user.fullName = str(b.fullName);
    if ('email' in b) user.email = str(b.email).toLowerCase();
    if ('phone' in b) user.phone = normalizePhone(b.phone);
    if ('role' in b) user.role = b.role as MockUser['role'];
    if ('branchIds' in b) user.branchIds = b.branchIds as string[];
    if (typeof b.isActive === 'boolean') user.isActive = b.isActive;
    saveUsers();
    return HttpResponse.json(toApiStaff(user));
  }),
  http.post('*/api/users/:id/reset-password', async ({ request, params }) => {
    await wait();
    const { refused } = adminOnly(request);
    if (refused) return refused;
    const user = staffAccount(params.id);
    if (!user) return error(404, 'not_found', 'User not found.');
    if (user.role === 'admin')
      return error(
        403,
        'admin_protected',
        'Use "Forgot password" or "Change password" for the admin account.',
      );
    user.password = temporaryPassword();
    user.mustChangePassword = true;
    saveUsers();
    return HttpResponse.json({ temporaryPassword: user.password });
  }),
];

// Every mock endpoint.
export const handlers = [
  ...toolHandlers,
  ...auditHandlers,
  ...scheduleHandlers,
  ...settingsHandlers,
  ...userHandlers,
  ...authHandlers,
  ...branchHandlers,
  ...companyHandlers,
  ...patientHandlers,
  ...appointmentHandlers,
  ...examHandlers,
  ...recallHandlers,
  ...patientFileHandlers,
  ...notificationHandlers,
  ...jobOrderHandlers,
  ...orderHandlers,
  ...reportHandlers,
];
