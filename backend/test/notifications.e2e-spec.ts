import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { clinicDateOf, clinicInstant } from './../src/common/clinic-time.js';
import { hashPassword } from './../src/common/password.js';
import type { MailMessage } from './../src/mail/mail.service.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';
const TAGUIG = '22222222-2222-4222-8222-222222222222';
const DAY = 24 * 60 * 60 * 1000;

type Auth = { Authorization: string };

describe('Notifications and the no-show job (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let sentMail: MailMessage[];
  let admin: Auth;
  let staff: Auth;
  let patient: Auth;
  let patientId: string;

  const http = () => request(app.getHttpServer());
  /** A Manila day `offset` days from today, at a clock time. */
  const at = (offset: number, minutes: number) =>
    clinicInstant(clinicDateOf(new Date(Date.now() + offset * DAY)), minutes);
  const addAppointment = (
    status: string,
    startsAt: Date,
    overrides: Record<string, unknown> = {},
  ) => {
    const row = {
      id: randomUUID(),
      patientId,
      branchId: PASAY,
      optometristId: null,
      status,
      source: 'online',
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60_000),
      reason: null,
      notes: null,
      cancelReason: null,
      cancelledAt: null,
      createdAt: new Date(),
      ...overrides,
    };
    db.appointments.push(row);
    return row.id;
  };
  const statusOf = (id: string) =>
    db.appointments.find((a) => a.id === id)!.status;

  beforeEach(async () => {
    db = createFakePrisma();
    sentMail = [];
    db.addBranch({ id: PASAY, code: 'PASAY', name: 'MRB Pasay' });
    db.addBranch({ id: TAGUIG, code: 'TAGUIG', name: 'MRB Taguig' });
    const pw = await hashPassword('password-1');
    db.addUser({
      email: 'admin@mrb.test',
      passwordHash: pw,
      role: 'admin',
      fullName: 'Admin',
    });
    db.addUser(
      {
        email: 'staff@mrb.test',
        passwordHash: pw,
        role: 'staff',
        fullName: 'Ana',
      },
      [PASAY],
    );
    app = await createTestApp(db, sentMail);
    admin = await bearer(app, 'admin@mrb.test', 'password-1');
    staff = await bearer(app, 'staff@mrb.test', 'password-1');
    await http()
      .post('/api/auth/register')
      .send({
        privacyConsent: true,
        fullName: 'Pat Santos',
        phone: '09171230000',
        email: 'pat@example.com',
        password: 'patient-pass',
        birthDate: '1990-01-01',
      })
      .expect(201);
    patient = await bearer(app, '09171230000', 'patient-pass');
    patientId = db.patients[0].id as string;
    sentMail.length = 0; // ignore any welcome mail
  });

  afterEach(async () => {
    await app.close();
  });

  describe('appointment notifications', () => {
    it('staff confirm → in-app + email to the patient', async () => {
      const id = addAppointment('pending', at(2, 9 * 60));
      await http()
        .post(`/api/appointments/${id}/confirm`)
        .set(staff)
        .expect(200);

      const res = await http()
        .get('/api/me/notifications')
        .set(patient)
        .expect(200);
      expect(res.body.total).toBe(1);
      expect(res.body.items[0]).toMatchObject({
        type: 'appointment_confirmed',
        title: 'Appointment confirmed',
        readAt: null,
        data: { appointmentId: id, branchId: PASAY },
      });
      expect(res.body.items[0].body).toContain('MRB Pasay');
      expect(res.body.items[0].body).toContain('9:00');
      expect(sentMail).toHaveLength(1);
      expect(sentMail[0]).toMatchObject({
        to: 'pat@example.com',
        subject: 'OCULA: Appointment confirmed',
      });
    });

    it('staff cancel (with reason) notifies; the patient cancelling their own does not', async () => {
      const a = addAppointment('confirmed', at(2, 9 * 60));
      await http()
        .post(`/api/appointments/${a}/cancel`)
        .set(staff)
        .send({ reason: 'Clinic had to' })
        .expect(200);
      const b = addAppointment('pending', at(3, 9 * 60));
      await http()
        .post(`/api/appointments/${b}/cancel`)
        .set(patient)
        .send({ reason: 'Busy' })
        .expect(200);

      const res = await http()
        .get('/api/me/notifications')
        .set(patient)
        .expect(200);
      expect(res.body.total).toBe(1);
      expect(res.body.items[0]).toMatchObject({
        type: 'appointment_cancelled',
      });
      expect(res.body.items[0].body).toContain('(Clinic had to)');
    });

    it('no email when the patient has none; nothing when the file has no login', async () => {
      db.users.find((u) => u.email === 'pat@example.com')!.email = null;
      const id = addAppointment('pending', at(2, 9 * 60));
      await http()
        .post(`/api/appointments/${id}/confirm`)
        .set(staff)
        .expect(200);
      expect(sentMail).toHaveLength(0);
      const count = await http()
        .get('/api/me/notifications/unread-count')
        .set(patient)
        .expect(200);
      expect(count.body).toEqual({ count: 1 });

      // A walk-in file without a portal account.
      const file = await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName: 'No Login' })
        .expect(201);
      const other = addAppointment('pending', at(2, 10 * 60), {
        patientId: file.body.id,
      });
      await http()
        .post(`/api/appointments/${other}/confirm`)
        .set(staff)
        .expect(200);
      expect(db.notifications).toHaveLength(1);
    });

    it('unread count, mark one read, mark all read; others cannot touch yours', async () => {
      for (const day of [2, 3, 4]) {
        const id = addAppointment('pending', at(day, 9 * 60));
        await http()
          .post(`/api/appointments/${id}/confirm`)
          .set(staff)
          .expect(200);
      }
      const count = async () =>
        (
          await http()
            .get('/api/me/notifications/unread-count')
            .set(patient)
            .expect(200)
        ).body.count as number;
      expect(await count()).toBe(3);

      const list = await http()
        .get('/api/me/notifications?pageSize=2')
        .set(patient)
        .expect(200);
      expect(list.body).toMatchObject({ total: 3, page: 1, pageSize: 2 });
      const first = list.body.items[0].id as string;

      await http()
        .post(`/api/me/notifications/${first}/read`)
        .set(staff)
        .expect(404);
      const read = await http()
        .post(`/api/me/notifications/${first}/read`)
        .set(patient)
        .expect(200);
      expect(read.body.readAt).toBeTruthy();
      expect(read.body).not.toHaveProperty('userId');
      expect(await count()).toBe(2);
      const unread = await http()
        .get('/api/me/notifications?unread=true')
        .set(patient)
        .expect(200);
      expect(unread.body.total).toBe(2);

      const all = await http()
        .post('/api/me/notifications/read-all')
        .set(patient)
        .expect(200);
      expect(all.body).toEqual({ updated: 2 });
      expect(await count()).toBe(0);

      // Staff have their own (empty) list.
      const mine = await http()
        .get('/api/me/notifications')
        .set(staff)
        .expect(200);
      expect(mine.body.total).toBe(0);
      await http().get('/api/me/notifications').expect(401);
    });
  });

  describe('no-show job', () => {
    it("marks earlier days' pending/confirmed visits; leaves future and checked-in ones", async () => {
      const yesterdayPending = addAppointment('pending', at(-1, 9 * 60));
      const yesterdayConfirmed = addAppointment('confirmed', at(-2, 10 * 60));
      const yesterdayDone = addAppointment('completed', at(-1, 11 * 60));
      const tomorrow = addAppointment('confirmed', at(1, 9 * 60));
      const taguig = addAppointment('pending', at(-1, 9 * 60), {
        branchId: TAGUIG,
      });

      await http()
        .post('/api/appointments/mark-no-shows')
        .set(staff)
        .expect(403);
      const res = await http()
        .post('/api/appointments/mark-no-shows')
        .set(admin)
        .expect(200);
      expect(res.body.branches).toEqual(
        expect.arrayContaining([
          { code: 'TAGUIG', marked: 1 },
          expect.objectContaining({ code: 'PASAY' }),
        ]),
      );
      expect(statusOf(yesterdayPending)).toBe('no_show');
      expect(statusOf(yesterdayConfirmed)).toBe('no_show');
      expect(statusOf(taguig)).toBe('no_show');
      expect(statusOf(yesterdayDone)).toBe('completed');
      expect(statusOf(tomorrow)).toBe('confirmed');
      expect(
        db.auditLogs.some((a) => a.action === 'appointment.no_show_auto'),
      ).toBe(true);
    });

    it("today's visits wait for the branch's closing time", async () => {
      const today = addAppointment('pending', at(0, 0)); // 00:00 today, already started
      // Closes at 23:59: not closed yet (unless the test runs in the last minute of the day).
      await http()
        .patch(`/api/branches/${PASAY}`)
        .set(admin)
        .send({ closingTime: '23:59' })
        .expect(200);
      await http()
        .post('/api/appointments/mark-no-shows')
        .set(admin)
        .expect(200);
      expect(statusOf(today)).toBe('pending');
      // Closes at 00:00: already closed today.
      await http()
        .patch(`/api/branches/${PASAY}`)
        .set(admin)
        .send({ closingTime: '00:00' })
        .expect(200);
      await http()
        .post('/api/appointments/mark-no-shows')
        .set(admin)
        .expect(200);
      expect(statusOf(today)).toBe('no_show');

      const bad = await http()
        .patch(`/api/branches/${PASAY}`)
        .set(admin)
        .send({ closingTime: '5pm' })
        .expect(422);
      expect(bad.body.error.fields).toHaveProperty('closingTime');
      const list = await http().get('/api/branches').set(staff).expect(200);
      expect(
        list.body.find((b: { id: string }) => b.id === PASAY).closingTime,
      ).toBe('00:00');
    });

    it('the cron route needs the CRON_SECRET bearer', async () => {
      addAppointment('pending', at(-1, 9 * 60));
      await http().get('/api/cron/daily').expect(401);
      await http()
        .get('/api/cron/daily')
        .set({ Authorization: 'Bearer nope' })
        .expect(401);
      const res = await http()
        .get('/api/cron/daily')
        .set({ Authorization: 'Bearer e2e-cron-secret' })
        .expect(200);
      expect(res.body.noShows.marked).toBe(1);
      // The old single-job route is gone.
      await http()
        .get('/api/cron/no-shows')
        .set({ Authorization: 'Bearer e2e-cron-secret' })
        .expect(404);
    });
  });
});
