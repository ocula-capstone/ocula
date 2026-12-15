import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  addDays,
  addMonths,
  clinicDateOf,
  clinicInstant,
  toDateColumn,
} from './../src/common/clinic-time.js';
import { hashPassword } from './../src/common/password.js';
import type { MailMessage } from './../src/mail/mail.service.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';
const TAGUIG = '22222222-2222-4222-8222-222222222222';

type Auth = { Authorization: string };

describe('Recalls and reminders (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let sentMail: MailMessage[];
  let admin: Auth;
  let staff: Auth;
  let taguigStaff: Auth;
  let patient: Auth;
  let patientId: string;
  let doctorId: string;

  const http = () => request(app.getHttpServer());
  const today = () => clinicDateOf(new Date());
  /** A final exam `monthsAgo` months (and `extraDays` days) before today. */
  const finalExam = (
    pid: string,
    monthsAgo: number,
    extraDays = 0,
    branchId = PASAY,
  ) => {
    const day = addDays(addMonths(today(), -monthsAgo), -extraDays);
    db.eyeExams.push({
      id: randomUUID(),
      patientId: pid,
      branchId,
      optometristId: doctorId,
      appointmentId: null,
      status: 'final',
      source: 'manual',
      examinedAt: clinicInstant(day, 10 * 60),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  };
  const newFile = async (fullName: string, phone?: string) =>
    (
      await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName, ...(phone ? { phone } : {}) })
        .expect(201)
    ).body.id as string;
  const run = () => http().post('/api/recalls/run').set(admin).expect(200);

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
    db.addUser(
      {
        email: 'tg@mrb.test',
        passwordHash: pw,
        role: 'staff',
        fullName: 'Tina',
      },
      [TAGUIG],
    );
    const doc = db.addUser(
      {
        email: 'doc@mrb.test',
        passwordHash: pw,
        role: 'optometrist',
        fullName: 'Dr. Cruz',
      },
      [PASAY, TAGUIG],
    );
    doctorId = doc.id as string;
    app = await createTestApp(db, sentMail);
    admin = await bearer(app, 'admin@mrb.test', 'password-1');
    staff = await bearer(app, 'staff@mrb.test', 'password-1');
    taguigStaff = await bearer(app, 'tg@mrb.test', 'password-1');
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
    sentMail.length = 0;
  });

  afterEach(async () => {
    await app.close();
  });

  it('creates one recall per patient from the latest final exam, 12 months later', async () => {
    finalExam(patientId, 24); // older exam is ignored
    finalExam(patientId, 11); // latest: due in about a month
    const file = await newFile('Walk In', '09175550000');
    finalExam(file, 12, 3); // due 3 days ago (overdue)
    db.eyeExams.push({
      ...db.eyeExams[0],
      id: randomUUID(),
      patientId: file,
      status: 'draft',
    });

    const res = await run();
    expect(res.body).toMatchObject({ created: 2, replaced: 0 });
    expect(db.recalls).toHaveLength(2);
    const mine = db.recalls.find((r) => r.patientId === patientId)!;
    expect(mine.dueDate).toEqual(toDateColumn(addMonths(today(), 1)));
    expect(mine.reason).toBe('12-month eye checkup');

    // Running again changes nothing.
    const again = await run();
    expect(again.body).toMatchObject({ created: 0, replaced: 0, booked: 0 });
    expect(db.recalls).toHaveLength(2);
  });

  it('a newer exam replaces the open recall', async () => {
    finalExam(patientId, 12);
    await run();
    finalExam(patientId, 0); // came back today
    const res = await run();
    expect(res.body).toMatchObject({ created: 1, replaced: 1 });
    expect(db.recalls.map((r) => r.status).sort()).toEqual([
      'booked',
      'pending',
    ]);
  });

  it('notifies due patients once (in-app + email); files without a login stay on the call list', async () => {
    finalExam(patientId, 12, 1); // due yesterday
    const file = await newFile('No Login');
    finalExam(file, 12);
    const res = await run();
    expect(res.body.notified).toBe(1);

    const notes = await http()
      .get('/api/me/notifications')
      .set(patient)
      .expect(200);
    expect(notes.body.items[0]).toMatchObject({
      type: 'recall_due',
      title: 'Time for your eye checkup',
    });
    expect(notes.body.items[0].body).toContain('was due on');
    expect(sentMail).toHaveLength(1);
    expect(db.recalls.find((r) => r.patientId === patientId)).toMatchObject({
      status: 'notified',
    });
    expect(db.recalls.find((r) => r.patientId === file)).toMatchObject({
      status: 'pending',
    });

    const staffNotes = () =>
      db.notifications.filter((n) => n.type === 'recalls_due').length;
    const summaries = staffNotes();
    expect(summaries).toBeGreaterThan(0);
    await run();
    // Patients aren't told twice; staff get one summary a day.
    expect(
      db.notifications.filter((n) => n.type === 'recall_due'),
    ).toHaveLength(1);
    expect(staffNotes()).toBe(summaries);
  });

  it('far-off recalls wait; an upcoming appointment marks the recall booked', async () => {
    finalExam(patientId, 6); // due in 6 months: outside the 30-day window
    await run();
    expect(db.recalls[0].status).toBe('pending');
    expect(db.notifications).toHaveLength(0);

    db.appointments.push({
      id: randomUUID(),
      patientId,
      branchId: PASAY,
      optometristId: null,
      status: 'confirmed',
      source: 'online',
      startsAt: clinicInstant(addDays(today(), 3), 9 * 60),
      endsAt: clinicInstant(addDays(today(), 3), 9 * 60 + 30),
    });
    const res = await run();
    expect(res.body.booked).toBe(1);
    expect(db.recalls[0].status).toBe('booked');
  });

  it('a new booking marks the open recall booked right away', async () => {
    finalExam(patientId, 12, 5);
    await run();
    expect(['pending', 'notified']).toContain(db.recalls[0].status);
    // Staff book a walk-in for the patient now; no nightly job needed.
    await http()
      .post('/api/appointments')
      .set(staff)
      .send({ patientId, branchId: PASAY, source: 'walk_in' })
      .expect(201);
    expect(db.recalls[0].status).toBe('booked');
  });

  it('call list: overdue, today, upcoming; branch guard; search', async () => {
    const overdue = await newFile('Overdue Olga', '09170000011');
    const dueToday = await newFile('Today Tomas', '09170000012');
    const later = await newFile('Later Lito', '09170000013');
    const farAway = await newFile('Far Fe', '09170000014');
    finalExam(overdue, 12, 10);
    finalExam(dueToday, 12);
    finalExam(later, 12, -20); // due in 20 days → inside the 30-day window
    finalExam(farAway, 3);
    finalExam(patientId, 12, 2, TAGUIG);
    await run();

    const names = async (q = '', as = staff) =>
      (await http().get(`/api/recalls${q}`).set(as).expect(200)).body.items.map(
        (r: { patient: { fullName: string } }) => r.patient.fullName,
      );
    expect(await names()).toEqual([
      'Overdue Olga',
      'Today Tomas',
      'Later Lito',
    ]);
    expect(await names('?due=overdue')).toEqual(['Overdue Olga']);
    expect(await names('?due=today')).toEqual(['Today Tomas']);
    expect(await names('?due=upcoming')).toEqual(['Today Tomas', 'Later Lito']);
    expect(await names('?due=all')).toEqual([
      'Overdue Olga',
      'Today Tomas',
      'Later Lito',
      'Far Fe',
    ]);
    expect(await names('?search=olga')).toEqual(['Overdue Olga']);
    expect(await names('?search=0917%200000%20012')).toEqual(['Today Tomas']);

    const first = (
      await http().get('/api/recalls?due=overdue').set(staff).expect(200)
    ).body.items[0];
    expect(first).toMatchObject({
      patient: { code: expect.stringMatching(/^P-/), hasAccount: false },
      branch: { code: 'PASAY' },
      dueDate: addDays(today(), -10),
      daysOverdue: 10,
      status: 'pending',
    });

    // Taguig staff only see Taguig's recall (the registered patient, notified by run).
    expect(await names('', taguigStaff)).toEqual(['Pat Santos']);
    expect(await names('?status=notified', admin)).toEqual(['Pat Santos']);
    const pat = (
      await http().get('/api/recalls?status=notified').set(admin).expect(200)
    ).body.items[0];
    expect(pat.patient).toMatchObject({
      email: 'pat@example.com',
      hasAccount: true,
    });
    await http().get('/api/recalls').set(patient).expect(403);
    await http().get('/api/recalls?due=soon').set(staff).expect(422);
  });

  it('staff mark contacted, booked or dismissed; closed recalls cannot move', async () => {
    const a = await newFile('A', '09170000021');
    const b = await newFile('B', '09170000022');
    finalExam(a, 12, 5);
    finalExam(b, 12, 5);
    await run();
    const idOf = (pid: string) =>
      db.recalls.find((r) => r.patientId === pid)!.id;

    const contacted = await http()
      .post(`/api/recalls/${idOf(a)}/contacted`)
      .set(staff)
      .expect(200);
    expect(contacted.body.status).toBe('notified');
    expect(contacted.body.lastContactedAt).toBeTruthy();
    expect(contacted.body.contactedBy).toEqual({
      id: expect.any(String),
      fullName: 'Ana',
    });
    await http()
      .post(`/api/recalls/${idOf(a)}/booked`)
      .set(staff)
      .expect(200);
    const closed = await http()
      .post(`/api/recalls/${idOf(a)}/dismiss`)
      .set(staff)
      .send({})
      .expect(409);
    expect(closed.body.error.code).toBe('invalid_status');

    const dismissed = await http()
      .post(`/api/recalls/${idOf(b)}/dismiss`)
      .set(staff)
      .send({ reason: 'Moved abroad' })
      .expect(200);
    expect(dismissed.body.status).toBe('dismissed');
    expect(
      db.auditLogs.find((l) => l.action === 'recall.dismissed')?.data,
    ).toMatchObject({ reason: 'Moved abroad' });

    await http()
      .post(`/api/recalls/${idOf(b)}/contacted`)
      .set(taguigStaff)
      .expect(404);
    await http().post('/api/recalls/run').set(staff).expect(403);
  });

  it('patient list: nextRecall, overdue_recall / due_today filters, next_recall sort', async () => {
    const olga = await newFile('Olga', '09170000031');
    const tomas = await newFile('Tomas', '09170000032');
    await newFile('Zed', '09170000033');
    finalExam(olga, 12, 4);
    finalExam(tomas, 12);
    await run();

    const list = await http()
      .get('/api/patients?sort=next_recall')
      .set(staff)
      .expect(200);
    const rows = list.body.items.map(
      (p: { fullName: string; nextRecall: string | null }) => [
        p.fullName,
        p.nextRecall,
      ],
    );
    expect(rows.slice(0, 2)).toEqual([
      ['Olga', addDays(today(), -4)],
      ['Tomas', today()],
    ]);
    expect(rows.at(-1)[1]).toBeNull();

    const names = async (q: string) =>
      (
        await http().get(`/api/patients?${q}`).set(staff).expect(200)
      ).body.items.map((p: { fullName: string }) => p.fullName);
    expect(await names('status=overdue_recall')).toEqual(['Olga']);
    expect(await names('status=due_today')).toEqual(['Tomas']);
  });

  it("daily cron: no-shows, recalls and tomorrow's appointment reminders", async () => {
    finalExam(patientId, 12, 1);
    const tomorrow = addDays(today(), 1);
    for (const [status, minutes] of [
      ['confirmed', 9 * 60],
      ['pending', 10 * 60],
      ['cancelled', 11 * 60],
    ] as const) {
      db.appointments.push({
        id: randomUUID(),
        patientId,
        branchId: PASAY,
        optometristId: null,
        status,
        source: 'online',
        startsAt: clinicInstant(tomorrow, minutes),
        endsAt: clinicInstant(tomorrow, minutes + 30),
      });
    }
    await http().get('/api/cron/daily').expect(401);
    const res = await http()
      .get('/api/cron/daily')
      .set({ Authorization: 'Bearer e2e-cron-secret' })
      .expect(200);
    expect(res.body).toMatchObject({
      noShows: { marked: 0 },
      recalls: { created: 1 },
      reminders: { reminded: 2 },
    });
    // Booked tomorrow, so the recall is closed before anyone is told.
    expect(res.body.recalls.booked).toBe(1);

    const notes = await http()
      .get('/api/me/notifications')
      .set(patient)
      .expect(200);
    const types = notes.body.items.map((n: { type: string }) => n.type).sort();
    expect(types).toEqual(['appointment_reminder', 'appointment_reminder']);
    const pendingOne = notes.body.items.find((n: { body: string }) =>
      n.body.includes('still has to confirm'),
    );
    expect(pendingOne).toBeTruthy();
  });
});
