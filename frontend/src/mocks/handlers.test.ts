import { afterEach, describe, expect, it, vi } from 'vitest';
import { branches } from '@/mocks/users';
import {
  authedUser,
  forgetMockData,
  MOCK_CODE,
  resetMockData,
  saveMockData,
} from '@/mocks/handlers';
import { startFakeServer } from '@/test/fakeServer';

// Two patient rows for GET /patients; the demo data is off in tests.
vi.mock('@/mocks/demo', () => ({
  doctors: ['Dr. Jun Bueza', 'Dr. Daisie Bueza'],
  stock: [],
  receipts: [],
  // Ana's checkup is due; Ben's too, so his stays open when only Ana books.
  recalls: [
    {
      id: 'r-ana',
      patientId: 'P-1',
      patient: 'Ana Reyes',
      phone: null,
      hasAccount: false,
      reason: 'Yearly eye exam',
      dueDate: '2026-11-20',
      daysOverdue: 6,
      state: 'pending',
      lastContactedOn: null,
    },
    {
      id: 'r-ben',
      patientId: 'P-2',
      patient: 'Ben Cruz',
      phone: '+639175550102',
      hasAccount: false,
      reason: 'Yearly eye exam',
      dueDate: '2026-11-20',
      daysOverdue: 6,
      state: 'notified',
      lastContactedOn: null,
    },
  ],
  agenda: [
    {
      id: 'a-pending',
      patient: 'Ana Reyes',
      patientId: 'P-1',
      branch: 'PASAY',
      day: '2026-11-26',
      time: '9:00 AM',
      service: 'Eye exam',
      doctor: 'Dr. Jun Bueza',
      status: 'Pending',
    },
    {
      id: 'a-other',
      patient: 'Ben Cruz',
      patientId: 'P-2',
      branch: 'TAGUIG',
      day: '2026-11-27',
      time: '10:00 AM',
      service: 'Eye exam',
      doctor: null,
      status: 'Booked',
    },
  ],
  patients: [
    {
      id: 'P-1',
      code: 'P-1',
      name: 'Ana Reyes',
      phone: null,
      lastVisit: null,
      nextRecall: null,
      branch: null,
      balance: 0,
      visits: 0,
    },
    {
      id: 'P-2',
      code: 'P-2',
      name: 'Ben Cruz',
      phone: '+639175550102',
      email: 'ben.cruz@example.com',
      lastVisit: null,
      nextRecall: null,
      branch: null,
      balance: 0,
      visits: 0,
    },
  ],
}));

startFakeServer();

interface CallOptions {
  body?: unknown;
  token?: string;
  method?: 'GET' | 'POST';
}

async function call(path: string, { body, token, method = 'POST' }: CallOptions = {}) {
  const res = await fetch(`http://localhost/api/auth/${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : undefined };
}

// Clinic accounts finish with the emailed code, as the real sign-in does.
async function loginAs(identifier: string, password = 'password123') {
  const res = await call('login', { body: { identifier, password } });
  if (res.json?.step !== 'code') return res;
  return call('login/verify', { body: { challengeId: res.json.challengeId, code: MOCK_CODE } });
}

const changePassword = (token: string, currentPassword: string, newPassword: string) =>
  call('change-password', { body: { currentPassword, newPassword }, token });

// A new patient every time, so tests never collide on email or phone.
let seq = 0;
const newPatient = (overrides: Record<string, unknown> = {}) => {
  seq += 1;
  return {
    fullName: 'Test Patient',
    email: `patient${seq}@example.com`,
    phone: `0917${1000000 + seq}`,
    birthDate: '1990-05-21',
    password: 'password123',
    privacyConsent: true,
    ...overrides,
  };
};

describe('login', () => {
  it('works with an email and with a phone typed in any accepted way', async () => {
    const patient = newPatient({ phone: '09175550001' });
    expect((await call('register', { body: patient })).status).toBe(201);

    for (const identifier of [patient.email, '09175550001', '9175550001', '+63 917-555-0001']) {
      const res = await loginAs(identifier);
      expect(res.status).toBe(200);
      expect(res.json.user.phone).toBe('+639175550001');
      expect(res.json.accessToken).toBeTruthy();
    }
  });

  it('refuses a wrong password and an unknown account the same way', async () => {
    for (const res of [
      await loginAs('staff@ocula.test', 'wrong-password'),
      await loginAs('nobody@example.com'),
    ]) {
      expect(res.status).toBe(401);
      expect(res.json.error.code).toBe('invalid_credentials');
    }
  });

  it('asks clinic accounts for the emailed code, and a remembered device skips it', async () => {
    const first = await call('login', {
      body: { identifier: 'staff@ocula.test', password: 'password123' },
    });
    expect(first.json).toMatchObject({ step: 'code', sentTo: 's•••@ocula.test' });
    const { challengeId } = first.json;

    const wrong = await call('login/verify', { body: { challengeId, code: '000000' } });
    expect(wrong.json.error).toMatchObject({
      code: 'code_invalid',
      message: expect.stringMatching(/4 tries left/),
    });
    expect((await call('login/resend', { body: { challengeId } })).status).toBe(429); // 30 s wait

    const ok = await call('login/verify', {
      body: { challengeId, code: MOCK_CODE, rememberDevice: true },
    });
    expect(ok.json.accessToken).toBeTruthy();
    // The code works once.
    expect(
      (await call('login/verify', { body: { challengeId, code: MOCK_CODE } })).json.error.code,
    ).toBe('code_expired');

    const again = await call('login', {
      body: {
        identifier: 'staff@ocula.test',
        password: 'password123',
        deviceToken: ok.json.deviceToken,
      },
    });
    expect(again.json.accessToken).toBeTruthy();
  });

  it('asks for both boxes', async () => {
    const res = await call('login', { body: {} });
    expect(res.status).toBe(422);
    expect(Object.keys(res.json.error.fields).sort()).toEqual(['identifier', 'password']);
  });
});

describe('register', () => {
  it('creates a patient who is never forced to change the password', async () => {
    const res = await call('register', { body: newPatient() });
    expect(res.status).toBe(201);
    expect(res.json.user.role).toBe('patient');
    expect(res.json.user.mustChangePassword).toBe(false);
  });

  it('needs a real date of birth in the past', async () => {
    for (const birthDate of [undefined, '', '2001-02-30', '2999-01-01']) {
      const res = await call('register', { body: newPatient({ birthDate }) });
      expect(res.status).toBe(422);
      expect(Object.keys(res.json.error.fields)).toEqual(['birthDate']);
    }
  });

  it('needs a mobile phone, a valid email, a name and 8+ characters', async () => {
    const res = await call('register', {
      body: {
        fullName: '',
        email: 'nope',
        phone: '123',
        birthDate: '1990-05-21',
        password: 'short',
      },
    });
    expect(res.status).toBe(422);
    // No privacyConsent either: the Data Privacy Notice must be ticked.
    expect(Object.keys(res.json.error.fields).sort()).toEqual([
      'email',
      'fullName',
      'password',
      'phone',
      'privacyConsent',
    ]);
    expect(res.json.error.fields.password).toBe('Use at least 8 characters');
  });

  it('takes a patient with no email, as the real API does, and two of them never clash', async () => {
    for (const body of [newPatient({ email: undefined }), newPatient({ email: '' })]) {
      const res = await call('register', { body });
      expect(res.status).toBe(201);
      expect(res.json.user.email).toBeNull();
    }
  });

  it('refuses an email or a phone that is already registered', async () => {
    const first = newPatient({ phone: '09175550002' });
    await call('register', { body: first });

    const sameEmail = await call('register', { body: newPatient({ email: first.email }) });
    expect(sameEmail.status).toBe(409);
    expect(sameEmail.json.error.code).toBe('email_taken');

    const samePhone = await call('register', { body: newPatient({ phone: '+63 917 555 0002' }) });
    expect(samePhone.status).toBe(409);
    expect(samePhone.json.error.code).toBe('phone_taken');
  });
});

describe('sessions', () => {
  it('/me needs a token and returns that user', async () => {
    expect((await call('me', { method: 'GET' })).status).toBe(401);

    const login = await loginAs('staff@ocula.test');
    const me = await call('me', { method: 'GET', token: login.json.accessToken });
    expect(me.status).toBe(200);
    expect(me.json.email).toBe('staff@ocula.test');
    expect(me.json.branches).toHaveLength(1);
  });

  it('a refresh token stays valid until its replacement is used (a reload can lose the new one)', async () => {
    const { refreshToken: first } = (await loginAs('staff@ocula.test')).json;
    const second = (await call('refresh', { body: { refreshToken: first } })).json.refreshToken;
    // The page reloaded before saving `second`: `first` still works.
    const third = (await call('refresh', { body: { refreshToken: first } })).json.refreshToken;
    expect(third).toBeTruthy();
    // Using `third` retires the others.
    expect((await call('refresh', { body: { refreshToken: third } })).status).toBe(200);
    const reused = await call('refresh', { body: { refreshToken: second } });
    expect(reused.status).toBe(401);
    expect(reused.json.error.code).toBe('invalid_refresh_token');
    expect((await call('refresh', { body: { refreshToken: first } })).status).toBe(401);
  });

  it('logout ends the session', async () => {
    const { refreshToken } = (await loginAs('staff@ocula.test')).json;
    expect((await call('logout', { body: { refreshToken } })).status).toBe(204);
    expect((await call('refresh', { body: { refreshToken } })).status).toBe(401);
  });
});

describe('change and reset password', () => {
  it('a temporary password is changed once: old stops working, flag clears', async () => {
    const login = await loginAs('doctor.temp@ocula.test');
    expect(login.json.user.mustChangePassword).toBe(true);
    const token = login.json.accessToken;

    const wrong = await changePassword(token, 'nope', 'new-pass-123');
    expect(wrong.status).toBe(403);
    expect(wrong.json.error.code).toBe('wrong_current_password');

    expect((await changePassword(token, 'password123', 'short')).status).toBe(422);
    expect((await changePassword(token, 'password123', 'new-pass-123')).status).toBe(204);

    expect((await loginAs('doctor.temp@ocula.test')).status).toBe(401);
    const again = await loginAs('doctor.temp@ocula.test', 'new-pass-123');
    expect(again.status).toBe(200);
    expect(again.json.user.mustChangePassword).toBe(false);

    // The next test gets the seeded account back, whatever order the tests run in.
    resetMockData();
    const restored = await loginAs('doctor.temp@ocula.test');
    expect(restored.status).toBe(200);
    expect(restored.json.user.mustChangePassword).toBe(true);
  });

  it('change-password needs a signed-in user', async () => {
    const res = await call('change-password', {
      body: { currentPassword: 'a', newPassword: 'longenough1' },
    });
    expect(res.status).toBe(401);
  });

  it('reset-password accepts only the valid token and 8+ characters', async () => {
    const reset = (token: string, newPassword: string) =>
      call('reset-password', { body: { token, newPassword } });

    expect((await reset('valid-token', 'longenough1')).status).toBe(204);
    const expired = await reset('expired', 'longenough1');
    expect(expired.status).toBe(400);
    expect(expired.json.error.code).toBe('invalid_or_expired_token');
    expect((await reset('valid-token', 'short')).status).toBe(422);
  });
});

const requestWith = (authorization?: string) =>
  new Request('http://localhost/api/auth/me', {
    headers: authorization ? { Authorization: authorization } : {},
  });

describe('authedUser', () => {
  it('finds the user for a Bearer token', () => {
    expect(authedUser(requestWith('Bearer access-u-staff'))?.email).toBe('staff@ocula.test');
  });

  it('rejects a token sent without the Bearer prefix, like the real server', () => {
    expect(authedUser(requestWith('access-u-staff'))).toBeUndefined();
  });

  it('rejects an unknown token and a missing header', () => {
    expect(authedUser(requestWith('Bearer access-nobody'))).toBeUndefined();
    expect(authedUser(requestWith())).toBeUndefined();
  });
});

describe('POST /appointments/mark-no-shows (fake server)', () => {
  const mark = async () =>
    (
      await fetch('http://localhost/api/appointments/mark-no-shows', {
        method: 'POST',
        headers: { Authorization: 'Bearer access-u-admin' },
      })
    ).json();
  afterEach(() => vi.useRealTimers());

  it("marks today's visits once their branch has closed, as the server does", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 26 Nov, 10:00 in Manila: Pasay (closes 18:30) is still open.
    vi.setSystemTime(new Date('2026-11-26T10:00:00+08:00'));
    expect((await mark()).marked).toBe(0);
    vi.setSystemTime(new Date('2026-11-26T19:00:00+08:00'));
    const after = await mark();
    expect(after.marked).toBe(1);
    expect(after.branches).toContainEqual({ code: 'PASAY', marked: 1 });
  });
});

describe('POST /reports/eod (fake server)', () => {
  const post = async (path: string, body?: unknown) =>
    (
      await fetch(`http://localhost/api/reports/eod${path}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer access-u-staff', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    ).json();

  it('saving a checked day again keeps its check, as the server does', async () => {
    const day = { branchId: branches[0].id, date: '2026-12-01' };
    const saved = await post('', day);
    await post(`/${saved.id}/check`);
    const again = await post('', day);
    expect(again.checkedBy?.fullName).toBe('Sam Staff');
  });
});

describe('GET /patients (fake server)', () => {
  const list = async (query: string) => {
    const res = await fetch(`http://localhost/api/patients?${query}`, {
      headers: { Authorization: 'Bearer access-u-staff' },
    });
    return { status: res.status, json: await res.json() };
  };

  it('treats an empty status as no filter, as the real server does', async () => {
    const empty = await list('status=');
    expect(empty.status).toBe(200);
    expect(empty.json.total).toBe(2);
  });

  it('rejects an unknown status, sort or last visit with validation_failed', async () => {
    for (const query of ['status=has_balance,nope', 'sort=age', 'lastVisit=1y']) {
      const { status, json } = await list(query);
      expect(status).toBe(422);
      expect(json.error.code).toBe('validation_failed');
      expect(Object.keys(json.error.fields)).toEqual([query.split('=')[0]]);
    }
  });

  it('searches the email and the phone as the desk types it, like the real server', async () => {
    for (const search of ['ben.cruz@example', '0917 555 0102']) {
      const { json } = await list(`search=${encodeURIComponent(search)}`);
      expect(json.items.map((p: { fullName: string }) => p.fullName)).toEqual(['Ben Cruz']);
    }
  });
});

describe('appointments (fake server)', () => {
  const call = async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetch(`http://localhost/api/appointments${path}`, {
      method,
      headers: { Authorization: 'Bearer access-u-staff', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };

  it('lists a date range, and one branch when asked', async () => {
    const all = await call('?from=2026-11-26&to=2026-11-27');
    expect(all.json.items.map((a: { id: string }) => a.id)).toEqual(['a-pending', 'a-other']);
    const oneDay = await call('?from=2026-11-26&to=2026-11-26');
    expect(oneDay.json.items).toHaveLength(1);
    expect(oneDay.json.items[0]).toMatchObject({
      status: 'pending',
      startsAt: '2026-11-26T09:00:00+08:00',
      branch: { code: 'PASAY' },
    });
    const taguig = await call('?from=2026-11-26&to=2026-11-27&branchId=b-taguig');
    expect(taguig.json.items.map((a: { id: string }) => a.id)).toEqual(['a-other']);
  });

  it('moves a visit one step at a time, and refuses a wrong step with 409 invalid_status', async () => {
    const early = await call('/a-pending/check-in', 'POST');
    expect(early.status).toBe(409);
    expect(early.json.error.code).toBe('invalid_status');
    const confirmed = await call('/a-pending/confirm', 'POST');
    expect(confirmed.json.status).toBe('confirmed');
    const waiting = await call('/a-pending/check-in', 'POST');
    expect(waiting.json.status).toBe('checked_in');
  });

  it('cancels with who cancelled, and answers 404 for a visit that does not exist', async () => {
    const cancelled = await call('/a-other/cancel', 'POST', { cancelledBy: 'patient' });
    expect(cancelled.json).toMatchObject({ status: 'cancelled', cancelledBy: 'patient' });
    expect((await call('/nope/confirm', 'POST')).status).toBe(404);
  });

  // Monday 1 Mar 2027: Dr. Jun is in Taguig 9:00-5:00 and can do a Pasay morning first.
  const free = async (branchId: string) =>
    (await call(`/slots?branchId=${branchId}&date=2027-03-01`)).json.slots
      .filter((s: { available: boolean }) => s.available)
      .map(
        (s: { startsAt: string; optometrist: { id: string } }) =>
          `${s.startsAt.slice(11, 16)} ${s.optometrist.id}`,
      );
  const book = (branchId: string, time: string, optometristId?: string) =>
    call('', 'POST', {
      patientId: 'P-1',
      branchId,
      startsAt: `2027-03-01T${time}:00+08:00`,
      optometristId,
      reason: 'Eye exam',
    });

  it('follows the real week, and a Pasay morning keeps Dr. Jun out of Taguig until 10:00', async () => {
    expect((await free('b-taguig')).slice(0, 2)).toEqual([
      '09:00 Dr. Jun Bueza',
      '09:30 Dr. Jun Bueza',
    ]);
    expect(await free('b-pasay')).toContain('17:00 Dr. Daisie Bueza');

    expect((await book('b-pasay', '09:00', 'Dr. Jun Bueza')).status).toBe(201);
    expect((await free('b-taguig'))[0]).toBe('10:00 Dr. Jun Bueza');
    const clash = await book('b-taguig', '09:30', 'Dr. Jun Bueza');
    expect(clash.json.error.code).toBe('slot_taken');
    // The same patient cannot hold two visits at one time.
    expect((await book('b-taguig', '09:00')).json.error.code).toBe('patient_busy');
  });

  it("a booking closes the patient's open recalls, as the server does", async () => {
    const open = async () =>
      (
        await (
          await fetch('http://localhost/api/recalls?pageSize=100', {
            headers: { Authorization: 'Bearer access-u-staff' },
          })
        ).json()
      ).items.map((r: { id: string }) => r.id);
    expect(await open()).toEqual(['r-ana', 'r-ben']);
    expect((await book('b-pasay', '17:00')).status).toBe(201);
    expect(await open()).toEqual(['r-ben']);
  });

  it('a saved move reaches another tab, until a new day reseeds the demo', async () => {
    const startsAt = async () =>
      (await call('?from=2026-11-26&to=2026-11-26')).json.items[0].startsAt;
    await call('/a-pending/reschedule', 'PATCH', { startsAt: '2026-11-26T17:30:00+08:00' });
    saveMockData();
    // Another tab: its own seeded copy, then the storage event of the save.
    resetMockData();
    forgetMockData();
    expect(await startsAt()).toBe('2026-11-26T17:30:00+08:00');
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 86_400_000);
    forgetMockData();
    expect(await startsAt()).toBe('2026-11-26T09:00:00+08:00');
    vi.useRealTimers();
  });
});

describe('orders (fake server, as orders.dto.ts and orders.service.ts)', () => {
  const post = async (path: string, sent: Record<string, unknown>) => {
    const res = await fetch(`http://localhost/api/orders${path}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer access-u-staff', 'Content-Type': 'application/json' },
      body: JSON.stringify(sent),
    });
    return { status: res.status, json: await res.json() };
  };
  const order = (over: Record<string, unknown> = {}) => ({
    patientId: 'P-1',
    branchId: 'b-pasay',
    items: [{ productId: 'SVC-EXAM', quantity: 1 }],
    ...over,
  });
  const fields = async (sent: Record<string, unknown>) => {
    const res = await post('', order(sent));
    expect(res.status).toBe(422);
    return res.json.error.fields;
  };

  it('refuses a negative, over-cap or over-subtotal discount, a product twice and a price past the cap', async () => {
    expect(await fields({ discount: -1 })).toEqual({
      discount: 'discount must not be less than 0',
    });
    expect(await fields({ discount: 501 })).toEqual({
      discount: 'The discount is more than the subtotal.',
    });
    expect(await fields({ discount: 10_000_000 })).toEqual({
      discount: 'discount must not be greater than 9999999.99',
    });
    expect(
      await fields({
        items: [
          { productId: 'SVC-EXAM', quantity: 1 },
          { productId: 'SVC-EXAM', quantity: 1 },
        ],
      }),
    ).toEqual({ items: 'List each product once and set its quantity.' });
    expect(
      await fields({
        items: [{ description: 'Frame repair', unitPrice: 10_000_000, quantity: 1 }],
      }),
    ).toEqual({ 'items.0.unitPrice': 'unitPrice must not be greater than 9999999.99' });
    expect((await post('', order({ discount: 500 }))).status).toBe(201);
  });

  it('refuses a payment past the cap', async () => {
    const { json } = await post('', order());
    await post(`/${json.id}/confirm`, {});
    const paid = await post(`/${json.id}/payments`, { amount: 10_000_000, method: 'cash' });
    expect(paid.json.error.fields).toEqual({
      amount: 'amount must not be greater than 9999999.99',
    });
  });
});

describe('GET /field-work/queue (fake server, as field-work.service.ts)', () => {
  const as = (user: string) => ({
    Authorization: `Bearer access-${user}`,
    'Content-Type': 'application/json',
  });
  const statusIn = async (user: string, query = '') => {
    const res = await fetch(`http://localhost/api/field-work/queue?companyId=co-acme${query}`, {
      headers: as(user),
    });
    return (await res.json()).items.find((i: { patient: { id: string } }) => i.patient.id === 'P-1')
      ?.queueStatus;
  };

  it("lists a visit only at the branch asked for, or a staff member's own branches", async () => {
    const checkIn = await fetch('http://localhost/api/field-work/check-in', {
      method: 'POST',
      headers: as('u-admin'),
      body: JSON.stringify({ companyId: 'co-acme', patientId: 'P-1', branchId: 'b-pasay' }),
    });
    expect(checkIn.status).toBe(201);
    expect(await statusIn('u-admin')).toBe('waiting');
    expect(await statusIn('u-admin', '&branchId=b-taguig')).toBe('registered');
    expect(await statusIn('u-staff')).toBe('waiting');
    expect(await statusIn('u-staff-taguig')).toBe('registered');
  });
});

describe('roles (fake server, as the controllers’ @Roles)', () => {
  const status = async (user: string, path: string, method = 'GET', body: unknown = {}) =>
    (
      await fetch(`http://localhost/api${path}`, {
        method,
        headers: { Authorization: `Bearer access-${user}`, 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify(body),
      })
    ).status;

  it('keeps patients out of the clinic lists', async () => {
    for (const path of [
      '/settings',
      '/recalls',
      '/patients',
      '/patients/P-1/history',
      '/schedules',
      '/reports/eod',
    ])
      expect(await status('u-patient', path), path).toBe(403);
    expect(await status('u-patient', '/patients', 'POST', { fullName: 'X Y' })).toBe(403);
    expect(await status('u-patient', '/patients/P-1', 'PATCH', { fullName: 'X Y' })).toBe(403);
  });

  it('a doctor adds and edits patient files, but logins and recall calls are the desk’s', async () => {
    expect(await status('u-doctor', '/patients', 'POST', { fullName: 'New Person' })).toBe(201);
    expect(await status('u-doctor', '/patients/P-1', 'PATCH', { fullName: 'Ana Reyes' })).toBe(200);
    for (const path of [
      '/patients/P-2/portal-access',
      '/patients/P-2/reset-password',
      '/recalls/r-ana/contacted',
      '/recalls/r-ana/dismiss',
    ])
      expect(await status('u-doctor', path, 'POST'), path).toBe(403);
  });

  it('saves a day only for today or earlier, at a branch the person works at', async () => {
    const save = (user: string, branchId: string, date: string) =>
      status(user, '/reports/eod', 'POST', { branchId, date });
    expect(await save('u-staff', 'b-pasay', '2999-01-01')).toBe(422);
    expect(await save('u-staff', 'b-taguig', '2026-12-01')).toBe(403);
    expect(await save('u-staff', 'b-pasay', '2026-12-01')).toBe(201);
  });
});
