import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { hashPassword } from './../src/common/password.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';
const TAGUIG = '22222222-2222-4222-8222-222222222222';

type Auth = { Authorization: string };

describe('Orders, payments and job orders (e2e)', () => {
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
  let examFeeId: string;

  const http = () => request(app.getHttpServer());
  const product = async (body: Record<string, unknown>) =>
    (await http().post('/api/products').set(admin).send(body).expect(201)).body
      .id as string;
  const receive = (productId: string, quantity: number, branchId = PASAY) =>
    http()
      .post('/api/inventory/receive')
      .set(admin)
      .send({ branchId, productId, quantity })
      .expect(200);
  const draft = (body: Record<string, unknown> = {}, as: Auth = staff) =>
    http()
      .post('/api/orders')
      .set(as)
      .send({
        patientId,
        branchId: PASAY,
        items: [
          { productId: frameId, quantity: 1 },
          { productId: lensId, quantity: 2 },
          { productId: examFeeId, quantity: 1 },
        ],
        ...body,
      });
  const stock = (productId: string, branchId = PASAY) =>
    db.inventoryItems.find(
      (r) => r.productId === productId && r.branchId === branchId,
    )?.quantity;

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
      price: 750.25,
    });
    examFeeId = await product({
      sku: 'SVC-EXAM',
      name: 'Eye exam',
      category: 'service',
      price: 500,
    });
    await receive(frameId, 3);
  });

  afterEach(async () => {
    await app.close();
  });

  describe('orders', () => {
    it('creates a draft with server-side prices and totals', async () => {
      const res = await draft({ discount: 100.5, notes: 'Rush' }).expect(201);
      expect(res.body).toMatchObject({
        code: 'OR-000001',
        status: 'draft',
        patient: { id: patientId, code: 'P-000001', fullName: 'Pat Santos' },
        branch: { id: PASAY },
        subtotal: 4500.5,
        discount: 100.5,
        total: 4400,
        amountPaid: 0,
        balance: 4400,
        payments: [],
        jobOrder: null,
        notes: 'Rush',
        createdBy: { fullName: 'Ana' },
      });
      expect(res.body.items).toHaveLength(3);
      expect(res.body.items[1]).toMatchObject({
        quantity: 2,
        unitPrice: 750.25,
        lineTotal: 1500.5,
      });
      // Drafts don't touch stock.
      expect(stock(frameId)).toBe(3);
      expect(db.auditLogs.some((a) => a.action === 'order.create')).toBe(true);
    });

    it('validates items, discount and prescription', async () => {
      const dup = await draft({
        items: [
          { productId: frameId, quantity: 1 },
          { productId: frameId, quantity: 1 },
        ],
      }).expect(422);
      expect(dup.body.error.fields).toHaveProperty('items');
      const empty = await draft({ items: [] }).expect(422);
      expect(empty.body.error.fields).toHaveProperty('items');
      const tooMuch = await draft({ discount: 999999 }).expect(422);
      expect(tooMuch.body.error.fields).toHaveProperty('discount');
      const rx = await draft({
        prescriptionId: '33333333-3333-4333-8333-333333333333',
      }).expect(422);
      expect(rx.body.error.fields).toHaveProperty('prescriptionId');

      await http()
        .patch(`/api/products/${frameId}`)
        .set(admin)
        .send({ isActive: false })
        .expect(200);
      const retired = await draft().expect(409);
      expect(retired.body.error.code).toBe('product_inactive');
    });

    it("links one of the patient's prescriptions", async () => {
      const rx = await http()
        .post('/api/prescriptions')
        .set(doctor)
        .send({ patientId, type: 'spectacles', odSphere: -1.25, osSphere: -1 })
        .expect(201);
      const res = await draft({ prescriptionId: rx.body.id }).expect(201);
      expect(res.body.prescriptionId).toBe(rx.body.id);
    });

    it('edits a draft (items replace the list) but not after confirming', async () => {
      const { body } = await draft().expect(201);
      const edited = await http()
        .patch(`/api/orders/${body.id}`)
        .set(staff)
        .send({
          items: [{ productId: frameId, quantity: 2 }],
          discount: 0,
          notes: '',
        })
        .expect(200);
      expect(edited.body).toMatchObject({
        subtotal: 5000,
        total: 5000,
        notes: null,
      });
      expect(edited.body.items).toHaveLength(1);

      await http()
        .post(`/api/orders/${body.id}/confirm`)
        .set(staff)
        .send({})
        .expect(200);
      const locked = await http()
        .patch(`/api/orders/${body.id}`)
        .set(staff)
        .send({ discount: 10 })
        .expect(409);
      expect(locked.body.error.code).toBe('order_not_draft');
    });

    it('confirm takes stock out (not services or lenses) and can open a job order', async () => {
      const { body } = await draft().expect(201);
      const res = await http()
        .post(`/api/orders/${body.id}/confirm`)
        .set(staff)
        .send({
          createJobOrder: true,
          lab: 'Essilor',
          promisedDate: '2026-12-08',
        })
        .expect(200);
      expect(res.body.status).toBe('confirmed');
      expect(res.body.jobOrder).toMatchObject({
        code: 'JO-000001',
        status: 'pending',
        lab: 'Essilor',
        promisedDate: '2026-12-08',
      });
      expect(stock(frameId)).toBe(2);
      // Lenses are ordered from the lab: no stock row, no movement.
      expect(db.inventoryItems.some((r) => r.productId === lensId)).toBe(false);
      const sales = db.stockMovements.filter((m) => m.type === 'sale');
      expect(sales.map((m) => [m.quantityChange, m.orderId, m.reason])).toEqual(
        [[-1, body.id, 'OR-000001']],
      );

      const again = await http()
        .post(`/api/orders/${body.id}/confirm`)
        .set(staff)
        .send({})
        .expect(409);
      expect(again.body.error.code).toBe('order_not_draft');
    });

    it('confirm fails with insufficient_stock and changes nothing', async () => {
      const { body } = await draft({
        items: [{ productId: frameId, quantity: 4 }],
      }).expect(201);
      const res = await http()
        .post(`/api/orders/${body.id}/confirm`)
        .set(staff)
        .send({})
        .expect(409);
      expect(res.body.error.code).toBe('insufficient_stock');
      expect(stock(frameId)).toBe(3);
    });

    it('cancel: a draft just closes; a confirmed order returns its stock', async () => {
      const a = (await draft().expect(201)).body;
      const noReason = await http()
        .post(`/api/orders/${a.id}/cancel`)
        .set(staff)
        .send({})
        .expect(422);
      expect(noReason.body.error.fields).toHaveProperty('reason');
      const cancelled = await http()
        .post(`/api/orders/${a.id}/cancel`)
        .set(staff)
        .send({ reason: 'Changed mind' })
        .expect(200);
      expect(cancelled.body).toMatchObject({
        status: 'cancelled',
        balance: 0,
        notes: 'Cancelled: Changed mind',
      });

      const b = (await draft().expect(201)).body;
      await http()
        .post(`/api/orders/${b.id}/confirm`)
        .set(staff)
        .send({ createJobOrder: true })
        .expect(200);
      expect(stock(frameId)).toBe(2);
      const res = await http()
        .post(`/api/orders/${b.id}/cancel`)
        .set(staff)
        .send({ reason: 'Wrong frame' })
        .expect(200);
      expect(res.body.jobOrder.status).toBe('cancelled');
      expect(stock(frameId)).toBe(3);
      expect(db.stockMovements.filter((m) => m.type === 'return')).toHaveLength(
        1,
      );

      const twice = await http()
        .post(`/api/orders/${b.id}/cancel`)
        .set(staff)
        .send({ reason: 'again' })
        .expect(409);
      expect(twice.body.error.code).toBe('invalid_status');
    });

    it('cannot cancel once money was taken', async () => {
      const { body } = await draft().expect(201);
      await http()
        .post(`/api/orders/${body.id}/confirm`)
        .set(staff)
        .send({})
        .expect(200);
      await http()
        .post(`/api/orders/${body.id}/payments`)
        .set(staff)
        .send({ amount: 1000, method: 'cash' })
        .expect(201);
      const res = await http()
        .post(`/api/orders/${body.id}/cancel`)
        .set(staff)
        .send({ reason: 'Refund' })
        .expect(409);
      expect(res.body.error.code).toBe('has_payments');
    });

    it('lists with filters: status, search by number, withBalance', async () => {
      const a = (await draft().expect(201)).body;
      const b = (
        await draft({ items: [{ productId: examFeeId, quantity: 1 }] }).expect(
          201,
        )
      ).body;
      await http()
        .post(`/api/orders/${a.id}/confirm`)
        .set(staff)
        .send({})
        .expect(200);
      await http()
        .post(`/api/orders/${b.id}/confirm`)
        .set(staff)
        .send({})
        .expect(200);
      await http()
        .post(`/api/orders/${b.id}/payments`)
        .set(staff)
        .send({ amount: 500, method: 'cash' })
        .expect(201);

      const all = await http().get('/api/orders').set(staff).expect(200);
      expect(all.body.total).toBe(2);
      const owing = await http()
        .get('/api/orders?withBalance=true')
        .set(staff)
        .expect(200);
      expect(owing.body.items.map((o: { id: string }) => o.id)).toEqual([a.id]);
      const done = await http()
        .get('/api/orders?status=completed')
        .set(staff)
        .expect(200);
      expect(done.body.items.map((o: { id: string }) => o.id)).toEqual([b.id]);
      const byCode = await http()
        .get('/api/orders?search=OR-000002')
        .set(staff)
        .expect(200);
      expect(byCode.body.items.map((o: { id: string }) => o.id)).toEqual([
        b.id,
      ]);
      const byNo = await http()
        .get('/api/orders?search=1')
        .set(staff)
        .expect(200);
      expect(byNo.body.items.map((o: { id: string }) => o.id)).toEqual([a.id]);
      const junk = await http()
        .get('/api/orders?search=hello')
        .set(staff)
        .expect(200);
      expect(junk.body.total).toBe(0);
      const byPatient = await http()
        .get(`/api/orders?patientId=${patientId}`)
        .set(staff)
        .expect(200);
      expect(byPatient.body.total).toBe(2);
    });

    it('branch guard and roles', async () => {
      const { body } = await draft().expect(201);
      await http().get(`/api/orders/${body.id}`).set(taguigStaff).expect(404);
      const list = await http().get('/api/orders').set(taguigStaff).expect(200);
      expect(list.body.total).toBe(0);
      const other = await draft({}, taguigStaff).expect(403);
      expect(other.body.error.code).toBe('branch_forbidden');
      await http().get(`/api/orders/${body.id}`).set(admin).expect(200);

      await http().get('/api/orders').set(doctor).expect(403);
      await http().get('/api/orders').set(patient).expect(403);
      await http().get('/api/job-orders').set(doctor).expect(403);
    });
  });

  describe('payments', () => {
    let orderId: string;

    beforeEach(async () => {
      orderId = (await draft().expect(201)).body.id;
    });

    it('needs a confirmed order', async () => {
      const res = await http()
        .post(`/api/orders/${orderId}/payments`)
        .set(staff)
        .send({ amount: 100, method: 'cash' })
        .expect(409);
      expect(res.body.error.code).toBe('order_not_confirmed');
    });

    it('takes partial payments, blocks overpayment, completes when paid (no job order)', async () => {
      await http()
        .post(`/api/orders/${orderId}/confirm`)
        .set(staff)
        .send({})
        .expect(200);
      const first = await http()
        .post(`/api/orders/${orderId}/payments`)
        .set(staff)
        .send({ amount: 1000, method: 'cash' })
        .expect(201);
      expect(first.body).toMatchObject({
        amountPaid: 1000,
        balance: 3500.5,
        status: 'confirmed',
      });

      const over = await http()
        .post(`/api/orders/${orderId}/payments`)
        .set(staff)
        .send({ amount: 3500.51, method: 'cash' })
        .expect(409);
      expect(over.body.error.code).toBe('overpayment');
      expect(over.body.error.message).toContain('3500.50');

      const noRef = await http()
        .post(`/api/orders/${orderId}/payments`)
        .set(staff)
        .send({ amount: 100, method: 'gcash' })
        .expect(422);
      expect(noRef.body.error.fields).toHaveProperty('reference');

      const last = await http()
        .post(`/api/orders/${orderId}/payments`)
        .set(staff)
        .send({ amount: 3500.5, method: 'gcash', reference: '1234 567 890' })
        .expect(201);
      expect(last.body).toMatchObject({
        amountPaid: 4500.5,
        balance: 0,
        status: 'completed',
      });
      expect(
        last.body.payments.map((p: { method: string }) => p.method),
      ).toEqual(['cash', 'gcash']);
      expect(last.body.payments[1]).toMatchObject({
        reference: '1234 567 890',
        receivedBy: { fullName: 'Ana' },
      });
      expect(
        db.auditLogs.filter((a) => a.action === 'payment.create'),
      ).toHaveLength(2);

      const afterDone = await http()
        .post(`/api/orders/${orderId}/payments`)
        .set(staff)
        .send({ amount: 1, method: 'cash' })
        .expect(409);
      expect(afterDone.body.error.code).toBe('overpayment');
    });

    it('rejects 0 and 3-decimal amounts', async () => {
      await http()
        .post(`/api/orders/${orderId}/confirm`)
        .set(staff)
        .send({})
        .expect(200);
      await http()
        .post(`/api/orders/${orderId}/payments`)
        .set(staff)
        .send({ amount: 0, method: 'cash' })
        .expect(422);
      await http()
        .post(`/api/orders/${orderId}/payments`)
        .set(staff)
        .send({ amount: 10.555, method: 'cash' })
        .expect(422);
    });
  });

  describe('typed lines (no product)', () => {
    it('sells a typed line with no stock; returns product null + description', async () => {
      const { body } = await draft({
        items: [
          { productId: frameId, quantity: 1 },
          { description: '  Frame repair  ', unitPrice: 150.5, quantity: 2 },
        ],
      }).expect(201);
      expect(body.subtotal).toBe(2801);
      expect(body.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            product: expect.objectContaining({ id: frameId }),
            description: null,
          }),
          expect.objectContaining({
            product: null,
            description: 'Frame repair',
            quantity: 2,
            unitPrice: 150.5,
            lineTotal: 301,
            lensOptions: [],
          }),
        ]),
      );

      // Editing other fields keeps the typed line.
      const edited = await http()
        .patch(`/api/orders/${body.id}`)
        .set(staff)
        .send({ discount: 1 })
        .expect(200);
      expect(edited.body.total).toBe(2800);
      expect(
        edited.body.items.find((i: { product: unknown }) => i.product === null),
      ).toMatchObject({ description: 'Frame repair', lineTotal: 301 });

      // Replacing the list with typed lines only (productId null is fine too).
      const replaced = await http()
        .patch(`/api/orders/${body.id}`)
        .set(staff)
        .send({
          discount: 0,
          items: [
            {
              productId: null,
              description: 'Nose pads',
              unitPrice: 80,
              quantity: 1,
            },
          ],
        })
        .expect(200);
      expect(replaced.body).toMatchObject({ subtotal: 80, total: 80 });
      expect(replaced.body.items).toEqual([
        expect.objectContaining({ product: null, description: 'Nose pads' }),
      ]);

      await http()
        .post(`/api/orders/${body.id}/confirm`)
        .set(staff)
        .send({})
        .expect(200);
      expect(stock(frameId)).toBe(3);
      expect(db.stockMovements.filter((m) => m.type === 'sale')).toHaveLength(
        0,
      );
      const cancelled = await http()
        .post(`/api/orders/${body.id}/cancel`)
        .set(staff)
        .send({ reason: 'Not needed' })
        .expect(200);
      expect(cancelled.body.status).toBe('cancelled');
      expect(db.stockMovements).toHaveLength(1); // only the opening receive
    });

    it('validates typed lines', async () => {
      const cases: [Record<string, unknown>, string][] = [
        [
          { description: 'ab', unitPrice: 100, quantity: 1 },
          'items.0.description',
        ],
        [
          { description: 'x'.repeat(121), unitPrice: 100, quantity: 1 },
          'items.0.description',
        ],
        [
          { description: 'Repair', unitPrice: 0, quantity: 1 },
          'items.0.unitPrice',
        ],
        [
          { description: 'Repair', unitPrice: 10.555, quantity: 1 },
          'items.0.unitPrice',
        ],
        [{ description: 'Repair', quantity: 1 }, 'items.0.unitPrice'],
        [{ unitPrice: 100, quantity: 1 }, 'items.0.description'],
        [{ description: 'Repair', unitPrice: 100 }, 'items.0.quantity'],
        [{ quantity: 1 }, 'items.0.productId'],
        [
          { productId: frameId, unitPrice: 1, quantity: 1 },
          'items.0.unitPrice',
        ],
        [
          {
            description: 'Lens fitting',
            unitPrice: 100,
            quantity: 1,
            lensOptions: ['anti_uv'],
          },
          'items.0.lensOptions',
        ],
      ];
      for (const [item, field] of cases) {
        const res = await draft({ items: [item] }).expect(422);
        expect(res.body.error.code).toBe('validation_failed');
        expect(res.body.error.fields).toHaveProperty([field]);
      }
      expect(db.orders).toHaveLength(0);
    });
  });

  describe('job orders', () => {
    let orderId: string;
    let jobId: string;

    beforeEach(async () => {
      orderId = (await draft().expect(201)).body.id;
      const res = await http()
        .post(`/api/orders/${orderId}/confirm`)
        .set(staff)
        .send({ createJobOrder: true })
        .expect(200);
      jobId = res.body.jobOrder.id;
    });

    it('staff mark that they called the patient; lists show who and when', async () => {
      const fresh = await http()
        .get(`/api/job-orders/${jobId}`)
        .set(staff)
        .expect(200);
      expect(fresh.body).toMatchObject({
        lastContactedAt: null,
        contactedBy: null,
        patient: { hasAccount: true, phone: '+639171230000' },
      });

      const called = await http()
        .post(`/api/job-orders/${jobId}/contacted`)
        .set(staff)
        .expect(200);
      expect(called.body.contactedBy).toEqual({
        id: expect.any(String),
        fullName: 'Ana',
      });
      expect(called.body.lastContactedAt).not.toBeNull();
      const list = await http().get('/api/job-orders').set(staff).expect(200);
      expect(list.body.items[0].contactedBy.fullName).toBe('Ana');

      // Not for doctors, other branches, or closed job orders.
      await http()
        .post(`/api/job-orders/${jobId}/contacted`)
        .set(doctor)
        .expect(403);
      await http()
        .post(`/api/job-orders/${jobId}/contacted`)
        .set(taguigStaff)
        .expect(404);
      db.jobOrders[0].status = 'released';
      const closed = await http()
        .post(`/api/job-orders/${jobId}/contacted`)
        .set(staff)
        .expect(409);
      expect(closed.body.error.code).toBe('invalid_status');
    });

    it('moves pending → at_lab → ready; no skipping back', async () => {
      const lab = await http()
        .post(`/api/job-orders/${jobId}/status`)
        .set(staff)
        .send({ status: 'at_lab' })
        .expect(200);
      expect(lab.body).toMatchObject({
        code: 'JO-000001',
        status: 'at_lab',
        order: {
          id: orderId,
          code: 'OR-000001',
          total: 4500.5,
          balance: 4500.5,
        },
        patient: { code: 'P-000001' },
        branch: { id: PASAY },
      });
      const back = await http()
        .post(`/api/job-orders/${jobId}/status`)
        .set(staff)
        .send({ status: 'at_lab' })
        .expect(409);
      expect(back.body.error.code).toBe('invalid_status');
      expect(db.notifications).toHaveLength(0);
      await http()
        .post(`/api/job-orders/${jobId}/status`)
        .set(staff)
        .send({ status: 'ready' })
        .expect(200);
      const note = await http()
        .get('/api/me/notifications')
        .set(patient)
        .expect(200);
      expect(note.body.items[0]).toMatchObject({
        type: 'job_order_ready',
        title: 'Your glasses are ready',
        data: { orderId, jobOrderId: jobId },
      });
      expect(note.body.items[0].body).toContain('balance of ₱4500.50');
      await http()
        .post(`/api/job-orders/${jobId}/status`)
        .set(staff)
        .send({ status: 'released' })
        .expect(422);
    });

    it('release needs ready and a zero balance; then the order completes', async () => {
      const early = await http()
        .post(`/api/job-orders/${jobId}/release`)
        .set(staff)
        .expect(409);
      expect(early.body.error.code).toBe('invalid_status');
      await http()
        .post(`/api/job-orders/${jobId}/status`)
        .set(staff)
        .send({ status: 'ready' })
        .expect(200);

      await http()
        .post(`/api/orders/${orderId}/payments`)
        .set(staff)
        .send({ amount: 2000, method: 'cash' })
        .expect(201);
      const due = await http()
        .post(`/api/job-orders/${jobId}/release`)
        .set(staff)
        .expect(409);
      expect(due.body.error.code).toBe('balance_due');
      expect(due.body.error.message).toContain('2500.50');

      const paid = await http()
        .post(`/api/orders/${orderId}/payments`)
        .set(staff)
        .send({ amount: 2500.5, method: 'card', reference: 'APPR 7781' })
        .expect(201);
      // Paid but not released yet, so still confirmed.
      expect(paid.body.status).toBe('confirmed');

      const released = await http()
        .post(`/api/job-orders/${jobId}/release`)
        .set(staff)
        .expect(200);
      expect(released.body.status).toBe('released');
      expect(released.body.releasedAt).toBeTruthy();
      expect(released.body.order.status).toBe('completed');

      const edit = await http()
        .patch(`/api/job-orders/${jobId}`)
        .set(staff)
        .send({ lab: 'x' })
        .expect(409);
      expect(edit.body.error.code).toBe('invalid_status');
    });

    it('edits lab, promised date and notes; validates the date', async () => {
      const res = await http()
        .patch(`/api/job-orders/${jobId}`)
        .set(staff)
        .send({ lab: 'Hoya', promisedDate: '2026-12-10', notes: 'Anti-glare' })
        .expect(200);
      expect(res.body).toMatchObject({
        lab: 'Hoya',
        promisedDate: '2026-12-10',
        notes: 'Anti-glare',
      });
      await http()
        .patch(`/api/job-orders/${jobId}`)
        .set(staff)
        .send({ promisedDate: '2026-02-31' })
        .expect(422);
    });

    it('lists by status and number, with branch guard', async () => {
      const list = await http()
        .get('/api/job-orders?status=pending')
        .set(staff)
        .expect(200);
      expect(list.body.total).toBe(1);
      const byCode = await http()
        .get('/api/job-orders?search=JO-000001')
        .set(staff)
        .expect(200);
      expect(byCode.body.items[0].id).toBe(jobId);
      const none = await http()
        .get('/api/job-orders')
        .set(taguigStaff)
        .expect(200);
      expect(none.body.total).toBe(0);
      await http().get(`/api/job-orders/${jobId}`).set(taguigStaff).expect(404);
      await http()
        .post(`/api/job-orders/${jobId}/status`)
        .set(taguigStaff)
        .send({ status: 'ready' })
        .expect(404);
    });

    it('filters by releasedFrom and sorts by releasedAt', async () => {
      const release = async (job: string, order: string) => {
        await http()
          .post(`/api/job-orders/${job}/status`)
          .set(staff)
          .send({ status: 'ready' })
          .expect(200);
        await http()
          .post(`/api/orders/${order}/payments`)
          .set(staff)
          .send({ amount: 4500.5, method: 'cash' })
          .expect(201);
        await http()
          .post(`/api/job-orders/${job}/release`)
          .set(staff)
          .expect(200);
      };
      const more = async () => {
        const id = (await draft().expect(201)).body.id as string;
        await receive(frameId, 1);
        const res = await http()
          .post(`/api/orders/${id}/confirm`)
          .set(staff)
          .send({ createJobOrder: true })
          .expect(200);
        return { order: id, job: res.body.jobOrder.id as string };
      };
      const second = await more();
      const third = await more(); // never released
      await release(jobId, orderId);
      await release(second.job, second.order);
      // Released on two different Manila days: Dec 1 and Dec 10.
      const at = (id: string, iso: string) =>
        (db.jobOrders.find((j) => j.id === id)!.releasedAt = new Date(iso));
      at(jobId, '2026-12-10T02:00:00Z');
      at(second.job, '2026-11-30T17:00:00Z'); // Dec 1, 01:00 Manila

      const ids = (res: request.Response) =>
        res.body.items.map((j: { id: string }) => j.id);
      const sorted = await http()
        .get('/api/job-orders?sort=releasedAt')
        .set(staff)
        .expect(200);
      expect(ids(sorted)).toEqual([jobId, second.job, third.job]);

      const fromDec1 = await http()
        .get('/api/job-orders?releasedFrom=2026-12-01&sort=releasedAt')
        .set(staff)
        .expect(200);
      expect(ids(fromDec1)).toEqual([jobId, second.job]);
      const fromDec2 = await http()
        .get('/api/job-orders?releasedFrom=2026-12-02')
        .set(staff)
        .expect(200);
      expect(fromDec2.body).toMatchObject({ total: 1 });
      expect(ids(fromDec2)).toEqual([jobId]);

      for (const bad of [
        'releasedFrom=2026-02-30',
        'releasedFrom=12/01/2026',
        'sort=jobNo',
      ]) {
        const res = await http()
          .get(`/api/job-orders?${bad}`)
          .set(staff)
          .expect(422);
        expect(Object.keys(res.body.error.fields)).toEqual([bad.split('=')[0]]);
      }
    });

    it('a confirmed order without one can get a job order later, once', async () => {
      const other = (
        await draft({ items: [{ productId: frameId, quantity: 1 }] }).expect(
          201,
        )
      ).body;
      const notYet = await http()
        .post(`/api/orders/${other.id}/job-order`)
        .set(staff)
        .send({})
        .expect(409);
      expect(notYet.body.error.code).toBe('invalid_status');
      await http()
        .post(`/api/orders/${other.id}/confirm`)
        .set(staff)
        .send({})
        .expect(200);
      const job = await http()
        .post(`/api/orders/${other.id}/job-order`)
        .set(staff)
        .send({ lab: 'In-house' })
        .expect(201);
      expect(job.body).toMatchObject({
        code: 'JO-000002',
        status: 'pending',
        lab: 'In-house',
      });
      const twice = await http()
        .post(`/api/orders/${orderId}/job-order`)
        .set(staff)
        .send({})
        .expect(409);
      expect(twice.body.error.code).toBe('job_order_exists');
    });
  });

  describe('patient portal', () => {
    it('shows own non-draft orders without staff notes or names', async () => {
      await draft({ notes: 'internal' }).expect(201);
      const confirmed = (await draft({ notes: 'internal' }).expect(201)).body;
      await http()
        .post(`/api/orders/${confirmed.id}/confirm`)
        .set(staff)
        .send({ createJobOrder: true, notes: 'lab note' })
        .expect(200);
      await http()
        .post(`/api/orders/${confirmed.id}/payments`)
        .set(staff)
        .send({ amount: 500, method: 'cash' })
        .expect(201);

      const res = await http().get('/api/me/orders').set(patient).expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toMatchObject({
        id: confirmed.id,
        code: 'OR-000002',
        balance: 4000.5,
        jobOrder: { status: 'pending' },
      });
      expect(res.body[0]).not.toHaveProperty('notes');
      expect(res.body[0]).not.toHaveProperty('createdBy');
      expect(res.body[0].payments[0]).not.toHaveProperty('receivedBy');
      expect(res.body[0].jobOrder).not.toHaveProperty('notes');
      expect(res.body[0].jobOrder).not.toHaveProperty('contactedBy');
      expect(res.body[0].jobOrder).not.toHaveProperty('lastContactedAt');

      await http().get('/api/me/orders').set(staff).expect(403);
    });
  });
});
