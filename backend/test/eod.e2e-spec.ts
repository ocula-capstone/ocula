import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  addDays,
  clinicDateOf,
  clinicInstant,
} from './../src/common/clinic-time.js';
import { hashPassword } from './../src/common/password.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';
const TAGUIG = '22222222-2222-4222-8222-222222222222';

type Auth = { Authorization: string };

describe('End-of-day reports (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let admin: Auth;
  let staff: Auth;
  let taguigStaff: Auth;
  let doctor: Auth;
  let doctorId: string;
  let doctor2Id: string;
  let patientId: string;
  const today = clinicDateOf(new Date());

  const http = () => request(app.getHttpServer());
  const preview = (as: Auth, query = `branchId=${PASAY}`) =>
    http().get(`/api/reports/eod/preview?${query}`).set(as);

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
    db.addUser(
      {
        email: 'tg@mrb.test',
        passwordHash: pw,
        role: 'staff',
        fullName: 'Tina',
      },
      [TAGUIG],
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
    doctor2Id = db.addUser(
      {
        email: 'doc2@mrb.test',
        passwordHash: pw,
        role: 'optometrist',
        fullName: 'Dr. Lim',
      },
      [PASAY],
    ).id;
    app = await createTestApp(db);
    admin = await bearer(app, 'admin@mrb.test', 'password-1');
    staff = await bearer(app, 'staff@mrb.test', 'password-1');
    taguigStaff = await bearer(app, 'tg@mrb.test', 'password-1');
    doctor = await bearer(app, 'doc@mrb.test', 'password-1');

    patientId = (
      await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName: 'Juan Cruz', homeBranchId: PASAY })
        .expect(201)
    ).body.id;

    // Today's visits at Pasay: one done, one still waiting, one cancelled,
    // one walk-in with the other doctor; plus yesterday's (not counted).
    const visit = (
      status: string,
      clock: number,
      extra: Record<string, unknown> = {},
    ) => {
      const startsAt = clinicInstant(today, clock * 60);
      db.appointments.push({
        id: randomUUID(),
        patientId,
        branchId: PASAY,
        optometristId: doctorId,
        status,
        source: 'staff',
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
        reason: null,
        notes: null,
        cancelReason: null,
        cancelledBy: null,
        cancelledAt: null,
        createdAt: new Date(),
        ...extra,
      });
    };
    visit('completed', 9);
    visit('confirmed', 10);
    visit('cancelled', 11);
    visit('checked_in', 12, { optometristId: doctor2Id, source: 'walk_in' });
    visit('completed', 9, {
      startsAt: clinicInstant(addDays(today, -1), 9 * 60),
    });

    // Exams today: two final (one per doctor), one draft.
    const exam = (optometristId: string, status: string) =>
      db.eyeExams.push({
        id: randomUUID(),
        patientId,
        branchId: PASAY,
        optometristId,
        appointmentId: null,
        status,
        source: 'manual',
        examinedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    exam(doctorId, 'final');
    exam(doctor2Id, 'final');
    exam(doctorId, 'draft');

    // A sale with a job order and two payments; the contact lenses run low.
    const product = async (body: Record<string, unknown>) =>
      (await http().post('/api/products').set(admin).send(body).expect(201))
        .body.id as string;
    const frame = await product({
      sku: 'FR-1',
      name: 'Wayfarer frame',
      category: 'frame',
      price: 2500,
    });
    const lens = await product({
      sku: 'CL-1',
      name: 'Monthly contact lenses',
      category: 'contact_lens',
      price: 750,
    });
    for (const [productId, quantity] of [
      [frame, 10],
      [lens, 4],
    ] as const)
      await http()
        .post('/api/inventory/receive')
        .set(admin)
        .send({ branchId: PASAY, productId, quantity })
        .expect(200);
    const order = (
      await http()
        .post('/api/orders')
        .set(staff)
        .send({
          patientId,
          branchId: PASAY,
          items: [
            { productId: frame, quantity: 1 },
            { productId: lens, quantity: 2 },
          ],
          discount: 100,
        })
        .expect(201)
    ).body;
    await http()
      .post(`/api/orders/${order.id}/confirm`)
      .set(staff)
      .send({ createJobOrder: true })
      .expect(200);
    for (const [amount, method] of [
      [1000, 'cash'],
      [500.5, 'gcash'],
    ] as const)
      await http()
        .post(`/api/orders/${order.id}/payments`)
        .set(staff)
        .send({ amount, method, reference: method === 'cash' ? null : 'REF-1' })
        .expect(201);
  });

  afterEach(async () => {
    await app.close();
  });

  it("staff see the day's work, money included", async () => {
    const res = await preview(staff).expect(200);
    expect(res.body).toMatchObject({
      branch: { code: 'PASAY' },
      date: today,
      visits: {
        total: 3,
        seen: 1,
        walkIns: 1,
        byStatus: { completed: 1, confirmed: 1, cancelled: 1, checked_in: 1 },
      },
      exams: { finalized: 2, drafts: 1 },
      newPatients: 1,
      ordersConfirmed: 1,
      jobOrders: { pending: 1, atLab: 0, ready: 0, releasedToday: 0 },
      money: { sales: 3900, payments: 1500.5 },
    });
    // Still open: the confirmed one and the walk-in, in time order.
    expect(
      res.body.visits.unfinished.map((v: { status: string }) => v.status),
    ).toEqual(['confirmed', 'checked_in']);
    expect(res.body.visits.unfinished[0].patient.code).toBe('P-000001');
    // 4 boxes in, 2 sold → 2 left, at or below the reorder level of 3.
    expect(res.body.stock.low).toEqual([
      expect.objectContaining({ sku: 'CL-1', quantity: 2, out: false }),
    ]);
    expect(res.body.stock.movements).toBe(4);
  });

  it('the admin also sees sales and payments by method', async () => {
    const res = await preview(admin).expect(200);
    expect(res.body.money).toEqual({
      sales: 3900,
      discounts: 100,
      payments: 1500.5,
      byMethod: { cash: 1000, gcash: 500.5, card: 0, salary_deduction: 0 },
    });
    // Another day is empty.
    const yesterday = await preview(
      admin,
      `branchId=${PASAY}&date=${addDays(today, -1)}`,
    ).expect(200);
    expect(yesterday.body.visits.seen).toBe(1);
    expect(yesterday.body.money.sales).toBe(0);
  });

  it('a doctor sees only their own visits and exams', async () => {
    const res = await preview(doctor).expect(200);
    expect(res.body.visits.total).toBe(2);
    expect(res.body.exams).toMatchObject({
      finalized: 1,
      drafts: 1,
      byOptometrist: [{ fullName: 'Dr. Cruz', count: 1 }],
    });
    expect(res.body.money.sales).toBe(3900);
  });

  it('saves one report per branch and day; saving again replaces it', async () => {
    const saved = await http()
      .post('/api/reports/eod')
      .set(staff)
      .send({ branchId: PASAY })
      .expect(201);
    expect(saved.body).toMatchObject({
      date: today,
      branch: { code: 'PASAY' },
      generatedBy: { fullName: 'Ana' },
      data: { visits: { seen: 1 }, money: { sales: 3900 } },
    });
    await http()
      .post('/api/reports/eod')
      .set(staff)
      .send({ branchId: PASAY })
      .expect(201);
    expect(db.eodReports).toHaveLength(1);
    expect(Number(db.eodReports[0].totalSales)).toBe(3900);

    const list = await http().get('/api/reports/eod').set(staff).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].data.money.sales).toBe(3900);
    const asAdmin = await http()
      .get(`/api/reports/eod/${saved.body.id}`)
      .set(admin)
      .expect(200);
    expect(asAdmin.body.data.money.payments).toBe(1500.5);
    // Other branch: hidden.
    await http()
      .get(`/api/reports/eod/${saved.body.id}`)
      .set(taguigStaff)
      .expect(404);
    expect(
      (await http().get('/api/reports/eod').set(taguigStaff).expect(200)).body,
    ).toHaveLength(0);
  });

  it('checks the day, the branch and the role', async () => {
    const future = await preview(
      staff,
      `branchId=${PASAY}&date=${addDays(today, 1)}`,
    ).expect(422);
    expect(future.body.error.fields).toHaveProperty('date');
    await preview(staff, `branchId=${PASAY}&date=2026-02-30`).expect(422);
    const other = await preview(taguigStaff).expect(403);
    expect(other.body.error.code).toBe('branch_forbidden');
    await http()
      .post('/api/reports/eod')
      .set(doctor)
      .send({ branchId: PASAY })
      .expect(403);
  });

  it('staff or a doctor approve a saved day; saving again keeps it; doctors see past days', async () => {
    const saved = await http()
      .post('/api/reports/eod')
      .set(staff)
      .send({ branchId: PASAY })
      .expect(201);
    expect(saved.body).toMatchObject({ checkedBy: null, checkedAt: null });

    const checked = await http()
      .post(`/api/reports/eod/${saved.body.id}/check`)
      .set(doctor)
      .expect(200);
    expect(checked.body.checkedBy).toEqual({
      id: doctorId,
      fullName: 'Dr. Cruz',
    });
    expect(checked.body.checkedAt).not.toBeNull();

    // Doctors see the archive too.
    const list = await http().get('/api/reports/eod').set(doctor).expect(200);
    expect(list.body[0]).toMatchObject({
      id: saved.body.id,
      checkedBy: { fullName: 'Dr. Cruz' },
      data: { money: { sales: 3900 } },
    });
    await http()
      .post(`/api/reports/eod/${saved.body.id}/check`)
      .set(taguigStaff)
      .expect(404);

    // A re-save keeps the approval (it is the only check; no printed sheet).
    const again = await http()
      .post('/api/reports/eod')
      .set(staff)
      .send({ branchId: PASAY })
      .expect(201);
    expect(again.body.id).toBe(saved.body.id);
    expect(again.body.checkedBy).toEqual({
      id: doctorId,
      fullName: 'Dr. Cruz',
    });
    expect(again.body.checkedAt).toBe(checked.body.checkedAt);

    // So does the nightly save.
    await http()
      .get('/api/cron/daily')
      .set({ Authorization: 'Bearer e2e-cron-secret' })
      .expect(200);
    const after = await http()
      .get(`/api/reports/eod/${saved.body.id}`)
      .set(staff)
      .expect(200);
    expect(after.body.checkedBy).toEqual({
      id: doctorId,
      fullName: 'Dr. Cruz',
    });
    expect(after.body.checkedAt).toBe(checked.body.checkedAt);
  });

  it('the nightly job saves every branch', async () => {
    const res = await http()
      .get('/api/cron/daily')
      .set({ Authorization: 'Bearer e2e-cron-secret' })
      .expect(200);
    expect(res.body.eod).toEqual({ saved: 2 });
    expect(db.eodReports).toHaveLength(2);
    const list = await http().get('/api/reports/eod').set(admin).expect(200);
    expect(list.body[0].generatedBy).toBeNull();
  });
});
