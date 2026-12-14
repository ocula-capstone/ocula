import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { addDays, clinicDateOf } from './../src/common/clinic-time.js';
import { hashPassword } from './../src/common/password.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';
const TAGUIG = '22222222-2222-4222-8222-222222222222';
const DAY = 24 * 60 * 60 * 1000;

type Auth = { Authorization: string };

describe('Billing: discount type, lens options, salary deduction, refunds, revenue (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let admin: Auth;
  let staff: Auth;
  let taguigStaff: Auth;
  let doctor: Auth;
  let patient: Auth;
  let patientId: string;
  let frameId: string;
  let lensId: string;
  const today = clinicDateOf(new Date());

  const http = () => request(app.getHttpServer());
  const product = async (body: Record<string, unknown>) =>
    (await http().post('/api/products').set(admin).send(body).expect(201)).body
      .id as string;
  const draft = (body: Record<string, unknown> = {}) =>
    http()
      .post('/api/orders')
      .set(staff)
      .send({
        patientId,
        branchId: PASAY,
        items: [
          { productId: frameId, quantity: 1 },
          { productId: lensId, quantity: 2 },
        ],
        ...body,
      });
  /** A confirmed order: frame 2,500 + 2 lenses at 750 = 4,000 before discount. */
  const confirmed = async (body: Record<string, unknown> = {}) => {
    const o = await draft(body).expect(201);
    await http()
      .post(`/api/orders/${o.body.id}/confirm`)
      .set(staff)
      .send({})
      .expect(200);
    return o.body.id as string;
  };
  const pay = (
    id: string,
    amount: number,
    method = 'cash',
    reference?: string,
  ) =>
    http()
      .post(`/api/orders/${id}/payments`)
      .set(staff)
      .send({ amount, method, reference });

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
        fullName: 'Rica',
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
    db.addUser(
      {
        email: 'doc@mrb.test',
        passwordHash: pw,
        role: 'optometrist',
        fullName: 'Dr. Cruz',
      },
      [PASAY],
    );
    app = await createTestApp(db);
    admin = await bearer(app, 'admin@mrb.test', 'password-1');
    staff = await bearer(app, 'staff@mrb.test', 'password-1');
    taguigStaff = await bearer(app, 'tg@mrb.test', 'password-1');
    doctor = await bearer(app, 'doc@mrb.test', 'password-1');
    await http()
      .post('/api/auth/register')
      .send({
        privacyConsent: true,
        fullName: 'Pat Santos',
        phone: '09171230000',
        password: 'patient-pass',
        birthDate: '1990-01-01',
      })
      .expect(201);
    patient = await bearer(app, '09171230000', 'patient-pass');
    patientId = db.patients[0].id as string;
    frameId = await product({
      sku: 'FR-1',
      name: 'Wayfarer frame',
      category: 'frame',
      price: 2500,
    });
    lensId = await product({
      sku: 'LN-1',
      name: 'Single vision lens',
      category: 'lens',
      price: 750,
    });
    await http()
      .post('/api/inventory/receive')
      .set(admin)
      .send({ branchId: PASAY, productId: frameId, quantity: 20 })
      .expect(200);
  });

  afterEach(async () => {
    await app.close();
  });

  it('saves the discount type and the lens options', async () => {
    const res = await draft({
      items: [
        { productId: frameId, quantity: 1 },
        {
          productId: lensId,
          quantity: 2,
          lensOptions: ['photochromic', 'anti_uv', 'anti_uv'],
        },
      ],
      discount: 800,
      discountType: 'senior',
      discountReference: 'SC-2026-0001',
    }).expect(201);
    expect(res.body).toMatchObject({
      discount: 800,
      discountType: 'senior',
      discountReference: 'SC-2026-0001',
      total: 3200,
    });
    expect(res.body.items[1].lensOptions).toEqual(['photochromic', 'anti_uv']);
    expect(res.body.items[0].lensOptions).toEqual([]);

    // A discount without a type counts as "other"; no discount, no type.
    const plain = await draft({ discount: 100 }).expect(201);
    expect(plain.body.discountType).toBe('other');
    const none = await http()
      .patch(`/api/orders/${res.body.id}`)
      .set(staff)
      .send({ discount: 0 })
      .expect(200);
    expect(none.body).toMatchObject({
      discountType: null,
      discountReference: null,
    });

    // Lens options only on lenses, from the list.
    const onFrame = await draft({
      items: [{ productId: frameId, quantity: 1, lensOptions: ['anti_uv'] }],
    }).expect(422);
    expect(onFrame.body.error.fields.items).toContain('only for lenses');
    await draft({
      items: [{ productId: lensId, quantity: 1, lensOptions: ['gold'] }],
    }).expect(422);
    await draft({ discount: 50, discountType: 'vip' }).expect(422);
  });

  it('takes salary deduction with the company or employee number', async () => {
    const id = await confirmed();
    const missing = await pay(id, 1000, 'salary_deduction').expect(422);
    expect(missing.body.error.fields.reference).toContain('employee number');
    const ok = await pay(id, 1000, 'salary_deduction', 'ACME-0042').expect(201);
    expect(ok.body.payments[0]).toMatchObject({
      method: 'salary_deduction',
      reference: 'ACME-0042',
    });
  });

  it('refunds money and cancels a paid order', async () => {
    const id = await confirmed();
    await pay(id, 1000).expect(201);
    const refund = (body: Record<string, unknown>) =>
      http().post(`/api/orders/${id}/refunds`).set(staff).send(body);

    const tooMuch = await refund({
      amount: 1200,
      method: 'cash',
      reason: 'Backed out',
    }).expect(409);
    expect(tooMuch.body.error.code).toBe('refund_too_large');
    await refund({ amount: 400, method: 'gcash', reason: 'Backed out' }).expect(
      422,
    );
    const part = await refund({
      amount: 400,
      method: 'cash',
      reason: 'Changed the frame',
    }).expect(201);
    expect(part.body).toMatchObject({
      amountPaid: 600,
      refunded: 400,
      balance: 3400,
      refunds: [
        { amount: 400, method: 'cash', refundedBy: { fullName: 'Rica' } },
      ],
    });

    // Cancelling needs the money back first, or in the same step.
    const blocked = await http()
      .post(`/api/orders/${id}/cancel`)
      .set(staff)
      .send({ reason: 'Patient backed out' })
      .expect(409);
    expect(blocked.body.error.code).toBe('has_payments');
    const cancelled = await http()
      .post(`/api/orders/${id}/cancel`)
      .set(staff)
      .send({ reason: 'Patient backed out', refundMethod: 'cash' })
      .expect(200);
    expect(cancelled.body).toMatchObject({
      status: 'cancelled',
      amountPaid: 0,
      refunded: 1000,
      balance: 0,
    });
    expect(cancelled.body.cancelledAt).not.toBeNull();
    expect(cancelled.body.refunds).toHaveLength(2);
    await refund({ amount: 1, method: 'cash', reason: 'again' }).expect(409);
    expect(db.auditLogs.map((a) => a.action)).toContain('refund.create');

    // Patients see their refunds, without staff names.
    const mine = await http().get('/api/me/orders').set(patient).expect(200);
    expect(mine.body[0].refunds[0]).not.toHaveProperty('refundedBy');
  });

  it('lists paid and unpaid orders', async () => {
    const paidId = await confirmed();
    await pay(paidId, 4000).expect(201);
    const owingId = await confirmed();
    await pay(owingId, 500).expect(201);
    const ids = async (q: string) =>
      (
        await http().get(`/api/orders?${q}`).set(staff).expect(200)
      ).body.items.map((o: { id: string }) => o.id);
    expect(await ids('paid=true')).toEqual([paidId]);
    expect(await ids('paid=false')).toEqual([owingId]);
    expect(await ids('withBalance=true')).toEqual([owingId]);
  });

  describe('revenue report', () => {
    const revenue = (as: Auth = staff, q = `branchId=${PASAY}`) =>
      http().get(`/api/reports/revenue?${q}`).set(as);

    it("adds up the day: sales, items, discounts, collections, refunds and what's owed", async () => {
      // Today: a senior-discount sale paid in part (cash + GCash)…
      const sale = await confirmed({ discount: 800, discountType: 'senior' });
      await pay(sale, 1000).expect(201);
      await pay(sale, 500, 'gcash', 'GC-1').expect(201);
      // …and a sale cancelled with its 300 deposit refunded.
      const backedOut = await confirmed();
      await pay(backedOut, 300).expect(201);
      await http()
        .post(`/api/orders/${backedOut}/cancel`)
        .set(staff)
        .send({ reason: 'Backed out', refundMethod: 'cash' })
        .expect(200);
      // An order from 40 days ago: 2,000, paid 500 back then and 300 today.
      const oldId = randomUUID();
      const long = new Date(Date.now() - 40 * DAY);
      db.orders.push({
        id: oldId,
        orderNo: 99,
        patientId,
        branchId: PASAY,
        prescriptionId: null,
        status: 'confirmed',
        subtotal: 2000,
        discount: 0,
        discountType: null,
        discountReference: null,
        total: 2000,
        notes: null,
        createdById: null,
        confirmedAt: long,
        cancelledAt: null,
        createdAt: long,
        updatedAt: long,
      });
      db.payments.push({
        id: randomUUID(),
        orderId: oldId,
        amount: 500,
        method: 'cash',
        reference: null,
        paidAt: long,
        receivedById: null,
      });
      await pay(oldId, 300, 'card', 'CARD-9').expect(201);

      const res = await revenue().expect(200);
      expect(res.body).toMatchObject({
        reportNo: `EOD-PASAY-${today.replace(/-/g, '')}`,
        branch: { code: 'PASAY' },
        date: today,
        generatedBy: 'Rica',
        sales: {
          gross: 8000,
          discounts: 800,
          net: 7200,
          orders: 2,
          cancelled: { count: 1, amount: 4000 },
          refunds: { count: 1, amount: 300 },
        },
        collections: { total: 2100, count: 4 },
        receivables: {
          opening: 1500,
          newCredit: 1700, // 3,200 − 1,500 on today's sale
          collectedOnEarlier: 300,
          closing: 2900, // 1,700 today + 1,200 from 40 days ago
          aging: { current: 1700, days31to60: 1200, days61to90: 0, over90: 0 },
        },
      });
      expect(res.body.items).toEqual([
        {
          productId: frameId,
          name: 'Wayfarer frame',
          category: 'frame',
          quantity: 2,
          unitPrice: 2500,
          amount: 5000,
        },
        {
          productId: lensId,
          name: 'Single vision lens',
          category: 'lens',
          quantity: 4,
          unitPrice: 750,
          amount: 3000,
        },
      ]);
      expect(res.body.discountsByType).toEqual([
        { type: 'senior', count: 1, amount: 800 },
        { type: 'pwd', count: 0, amount: 0 },
        { type: 'promo', count: 0, amount: 0 },
        { type: 'other', count: 0, amount: 0 },
      ]);
      expect(res.body.collections.byMethod).toEqual([
        { method: 'cash', count: 2, amount: 1300 },
        { method: 'gcash', count: 1, amount: 500 },
        { method: 'card', count: 1, amount: 300 },
        { method: 'salary_deduction', count: 0, amount: 0 },
      ]);

      // Yesterday: nothing sold, but the old order was already owed.
      const before = await revenue(
        staff,
        `branchId=${PASAY}&date=${addDays(today, -1)}`,
      ).expect(200);
      expect(before.body.sales.orders).toBe(0);
      expect(before.body.receivables.closing).toBe(1500);
    });

    it('lists typed lines by description, after the products', async () => {
      await confirmed({
        items: [
          { productId: frameId, quantity: 1 },
          { description: 'Frame repair', unitPrice: 300, quantity: 1 },
        ],
      });
      await confirmed({
        items: [{ description: 'Frame repair', unitPrice: 300, quantity: 2 }],
      });
      await confirmed({
        items: [{ description: 'Nose pads', unitPrice: 80, quantity: 1 }],
      });
      const res = await revenue().expect(200);
      expect(res.body.sales.gross).toBe(3480);
      expect(res.body.items).toEqual([
        expect.objectContaining({ productId: frameId, category: 'frame' }),
        {
          productId: null,
          name: 'Frame repair',
          category: null,
          quantity: 3,
          unitPrice: 300,
          amount: 900,
        },
        {
          productId: null,
          name: 'Nose pads',
          category: null,
          quantity: 1,
          unitPrice: 80,
          amount: 80,
        },
      ]);
    });

    it('admin, staff and doctors of the branch; never patients', async () => {
      await revenue(doctor).expect(200);
      await revenue(admin).expect(200);
      await revenue(patient).expect(403);
      expect((await revenue(taguigStaff).expect(403)).body.error.code).toBe(
        'branch_forbidden',
      );
      await revenue(
        staff,
        `branchId=${PASAY}&date=${addDays(today, 1)}`,
      ).expect(422);
    });
  });
});
