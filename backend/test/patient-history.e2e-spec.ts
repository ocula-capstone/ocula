import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  addDays,
  clinicDateOf,
  toDateColumn,
} from './../src/common/clinic-time.js';
import { hashPassword } from './../src/common/password.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';
const TAGUIG = '22222222-2222-4222-8222-222222222222';
const DAY = 24 * 60 * 60 * 1000;

type Auth = { Authorization: string };

describe('Patient history (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let admin: Auth;
  let staff: Auth;
  let doctor: Auth;
  let patient: Auth;
  let doctorId: string;
  let patientId: string;
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const history = (as: Auth, id = patientId) =>
    http().get(`/api/patients/${id}/history`).set(as);
  const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
  const today = () => clinicDateOf(new Date());

  beforeEach(async () => {
    db = createFakePrisma();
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
    doctorId = db.addUser(
      {
        email: 'doc@mrb.test',
        passwordHash: pw,
        role: 'optometrist',
        fullName: 'Dr. Cruz',
      },
      [PASAY],
    ).id;
    app = await createTestApp(db);
    admin = await bearer(app, 'admin@mrb.test', 'password-1');
    staff = await bearer(app, 'staff@mrb.test', 'password-1');
    doctor = await bearer(app, 'doc@mrb.test', 'password-1');

    await http()
      .post('/api/auth/register')
      .send({
        privacyConsent: true,
        fullName: 'Maria Santos',
        phone: '09171230000',
        password: 'patient-pass',
        birthDate: '1990-01-01',
      })
      .expect(201);
    patient = await bearer(app, '09171230000', 'patient-pass');
    patientId = db.patients[0].id;

    // Visits: completed at Taguig 400 days ago, completed at Pasay 30 days ago,
    // and a cancelled one 5 days ago.
    const visit = (
      key: string,
      branchId: string,
      status: string,
      ago: number,
      extra: Record<string, unknown> = {},
    ) => {
      ids[key] = randomUUID();
      db.appointments.push({
        id: ids[key],
        patientId,
        branchId,
        optometristId: doctorId,
        status,
        source: 'staff',
        startsAt: daysAgo(ago),
        endsAt: new Date(daysAgo(ago).getTime() + 30 * 60_000),
        reason: 'Eye exam',
        notes: null,
        cancelReason: null,
        cancelledBy: null,
        cancelledAt: null,
        createdAt: daysAgo(ago),
        ...extra,
      });
    };
    visit('oldVisit', TAGUIG, 'completed', 400);
    visit('visit', PASAY, 'completed', 30);
    visit('cancelled', PASAY, 'cancelled', 5, {
      cancelReason: 'Out of town',
      cancelledBy: 'patient',
      cancelledAt: daysAgo(6),
    });

    // Exams: a final one at each branch, and a draft at each branch.
    const exam = (
      key: string,
      branchId: string,
      status: string,
      ago: number,
    ) => {
      ids[key] = randomUUID();
      db.eyeExams.push({
        id: ids[key],
        patientId,
        branchId,
        optometristId: doctorId,
        appointmentId: null,
        status,
        source: 'manual',
        examinedAt: daysAgo(ago),
        odSphere: '-1.25',
        osSphere: '-1.00',
        diagnosis: status === 'final' ? 'Myopia' : null,
        createdAt: daysAgo(ago),
        updatedAt: daysAgo(ago),
      });
    };
    exam('oldExam', TAGUIG, 'final', 400);
    exam('exam', PASAY, 'final', 30);
    exam('pasayDraft', PASAY, 'draft', 1);
    exam('taguigDraft', TAGUIG, 'draft', 2);

    // Prescriptions: an expired one from the old exam, a current one from the new exam.
    const rx = (key: string, examKey: string, ago: number, expires: string) => {
      ids[key] = randomUUID();
      db.prescriptions.push({
        id: ids[key],
        patientId,
        examId: ids[examKey],
        issuedById: doctorId,
        prescribedById: doctorId,
        type: 'spectacles',
        odSphere: '-1.25',
        osSphere: '-1.00',
        notes: null,
        issuedAt: daysAgo(ago),
        expiresAt: toDateColumn(expires),
        createdAt: daysAgo(ago),
      });
    };
    rx('oldRx', 'oldExam', 400, addDays(today(), -35));
    rx('rx', 'exam', 30, addDays(today(), 335));

    // Orders: a paid one at Taguig and one at Pasay with a ₱1,500 balance.
    const order = (
      key: string,
      branchId: string,
      status: string,
      total: number,
      paid: number[],
      ago: number,
    ) => {
      ids[key] = randomUUID();
      db.orders.push({
        id: ids[key],
        orderNo: db.orders.length + 1,
        patientId,
        branchId,
        prescriptionId: null,
        status,
        subtotal: total,
        discount: 0,
        total,
        notes: null,
        createdById: null,
        createdAt: daysAgo(ago),
        updatedAt: daysAgo(ago),
      });
      for (const amount of paid)
        db.payments.push({
          id: randomUUID(),
          orderId: ids[key],
          amount,
          method: 'cash',
          reference: null,
          paidAt: daysAgo(ago),
          receivedById: null,
        });
    };
    order('oldOrder', TAGUIG, 'completed', 2000, [2000], 400);
    order('order', PASAY, 'confirmed', 3500, [2000], 30);

    // Recalls: the old one booked, the new one open.
    const recall = (key: string, status: string, due: string) => {
      ids[key] = randomUUID();
      db.recalls.push({
        id: ids[key],
        patientId,
        branchId: PASAY,
        dueDate: toDateColumn(due),
        reason: '12-month eye checkup',
        status,
        lastContactedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    };
    recall('oldRecall', 'booked', addDays(today(), -35));
    recall('recall', 'pending', addDays(today(), 335));
  });

  afterEach(async () => {
    await app.close();
  });

  it('staff get the whole history, both branches, newest first', async () => {
    const res = await history(staff).expect(200);
    const body = res.body;

    expect(body.patient).toMatchObject({
      id: patientId,
      code: 'P-000001',
      fullName: 'Maria Santos',
    });
    expect(body.summary).toMatchObject({
      visitCount: 2,
      balance: 1500,
      nextRecall: addDays(today(), 335),
      currentPrescriptionId: ids.rx,
    });
    const finalExam = db.eyeExams.find((e) => e.id === ids.exam)!;
    expect(body.summary.lastExamAt).toBe(
      (finalExam.examinedAt as Date).toISOString(),
    );

    // Visits: every status, newest first, with who cancelled.
    expect(body.visits.map((v: { id: string }) => v.id)).toEqual([
      ids.cancelled,
      ids.visit,
      ids.oldVisit,
    ]);
    expect(body.visits[0]).toMatchObject({
      status: 'cancelled',
      cancelReason: 'Out of town',
      cancelledBy: 'patient',
    });
    expect(body.visits[2].branch.code).toBe('TAGUIG');

    // Exams: finals from both branches, but only drafts from her own branch.
    expect(body.exams.map((e: { id: string }) => e.id)).toEqual([
      ids.pasayDraft,
      ids.exam,
      ids.oldExam,
    ]);
    expect(body.exams[1]).toMatchObject({
      status: 'final',
      diagnosis: 'Myopia',
      odSphere: -1.25,
    });

    // Prescriptions, with the expired one marked.
    expect(
      body.prescriptions.map((r: { id: string; isExpired: boolean }) => [
        r.id,
        r.isExpired,
      ]),
    ).toEqual([
      [ids.rx, false],
      [ids.oldRx, true],
    ]);

    // Orders with their payments.
    expect(body.orders.map((o: { id: string }) => o.id)).toEqual([
      ids.order,
      ids.oldOrder,
    ]);
    expect(body.orders[0]).toMatchObject({
      code: 'OR-000002',
      total: 3500,
      amountPaid: 2000,
      balance: 1500,
      payments: [{ amount: 2000, method: 'cash' }],
    });

    // Recalls, newest first.
    expect(
      body.recalls.map((r: { id: string; status: string }) => [r.id, r.status]),
    ).toEqual([
      [ids.recall, 'pending'],
      [ids.oldRecall, 'booked'],
    ]);
  });

  it('optometrists see the clinical history but no money', async () => {
    const res = await history(doctor).expect(200);
    expect(res.body.orders).toBeNull();
    expect(res.body.summary.balance).toBeNull();
    expect(res.body.exams).toHaveLength(3);
    expect(res.body.prescriptions).toHaveLength(2);
  });

  it('the admin also sees drafts from every branch', async () => {
    const res = await history(admin).expect(200);
    expect(res.body.exams.map((e: { id: string }) => e.id)).toContain(
      ids.taguigDraft,
    );
    expect(res.body.orders).toHaveLength(2);
  });

  it('a new file has an empty history', async () => {
    const file = await http()
      .post('/api/patients')
      .set(staff)
      .send({ fullName: 'Juan Cruz' })
      .expect(201);
    const res = await history(staff, file.body.id).expect(200);
    expect(res.body).toMatchObject({
      summary: {
        visitCount: 0,
        lastVisit: null,
        balance: 0,
        nextRecall: null,
        lastExamAt: null,
        currentPrescriptionId: null,
      },
      visits: [],
      exams: [],
      prescriptions: [],
      orders: [],
      recalls: [],
    });
  });

  it('logs who opened the record, only when they got it', async () => {
    const views = () => db.auditLogs.filter((a) => a.action === 'patient.view');
    await history(doctor).expect(200);
    expect(views()).toHaveLength(1);
    expect(views()[0]).toMatchObject({
      userId: doctorId,
      entity: 'patient',
      entityId: patientId,
    });
    await history(staff, randomUUID()).expect(404);
    await history(patient).expect(403);
    expect(views()).toHaveLength(1);
  });

  it('404 for an unknown patient; patients cannot use it', async () => {
    const res = await history(staff, randomUUID()).expect(404);
    expect(res.body.error.code).toBe('not_found');
    await history(patient).expect(403);
  });
});
