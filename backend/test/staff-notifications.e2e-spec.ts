import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  clinicDateOf,
  clinicInstant,
  dayOfWeek,
} from './../src/common/clinic-time.js';
import { hashPassword } from './../src/common/password.js';
import { PRIVACY_NOTICE_VERSION } from './../src/common/privacy.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';
const TAGUIG = '22222222-2222-4222-8222-222222222222';

type Auth = { Authorization: string };

/** A Monday about five weeks from now, so the tests never depend on today's date. */
function futureMonday(): string {
  let d = clinicDateOf(new Date(Date.now() + 35 * 24 * 3600 * 1000));
  while (dayOfWeek(d) !== 1) {
    d = clinicDateOf(
      new Date(clinicInstant(d, 12 * 60).getTime() + 24 * 3600 * 1000),
    );
  }
  return d;
}

describe('Staff notifications, privacy consent and shades (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let admin: Auth;
  let staff: Auth;
  let taguigStaff: Auth;
  let patient: Auth;
  let doctorId: string;
  const monday = futureMonday();
  const at = (clock: string) =>
    clinicInstant(
      monday,
      Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)),
    ).toISOString();

  const http = () => request(app.getHttpServer());
  const inbox = async (who: Auth, type?: string) => {
    const res = await http().get('/api/me/notifications').set(who).expect(200);
    return (
      res.body.items as {
        type: string;
        body: string;
        data: Record<string, string>;
      }[]
    ).filter((n) => !type || n.type === type);
  };
  const register = (body: Record<string, unknown>) =>
    http()
      .post('/api/auth/register')
      .send({
        fullName: 'Pat Santos',
        phone: '09171230000',
        password: 'patient-pass',
        birthDate: '1990-01-01',
        ...body,
      });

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
    taguigStaff = await bearer(app, 'tg@mrb.test', 'password-1');
  });

  afterEach(async () => {
    await app.close();
  });

  describe('privacy consent', () => {
    it('sign-up needs the patient to agree, and saves when they did', async () => {
      const missing = await register({}).expect(422);
      expect(missing.body.error.fields).toHaveProperty('privacyConsent');
      await register({ privacyConsent: false }).expect(422);

      await register({ privacyConsent: true }).expect(201);
      patient = await bearer(app, '09171230000', 'patient-pass');
      const mine = await http().get('/api/me/patient').set(patient).expect(200);
      expect(mine.body.consent).toMatchObject({
        version: PRIVACY_NOTICE_VERSION,
        recordedBy: null,
      });
      expect(Date.parse(mine.body.consent.at)).not.toBeNaN();
    });

    it('staff record it on a new file or later; patients and doctors cannot', async () => {
      const withConsent = await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName: 'Lola Rosa', privacyConsent: true })
        .expect(201);
      expect(withConsent.body.consent).toMatchObject({
        version: PRIVACY_NOTICE_VERSION,
        recordedBy: { fullName: 'Rica' },
      });

      const without = await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName: 'Walk In' })
        .expect(201);
      expect(without.body.consent).toBeNull();

      const doctor = await bearer(app, 'doc@mrb.test', 'password-1');
      await http()
        .post(`/api/patients/${without.body.id}/consent`)
        .set(doctor)
        .expect(403);
      const recorded = await http()
        .post(`/api/patients/${without.body.id}/consent`)
        .set(admin)
        .expect(200);
      expect(recorded.body.consent.recordedBy).toMatchObject({
        fullName: 'Admin',
      });
      expect(db.auditLogs.some((a) => a.action === 'patient.consent')).toBe(
        true,
      );
    });
  });

  describe('staff notifications', () => {
    it('a new online booking tells that branch’s staff and the admin, not the other branch', async () => {
      await http()
        .post('/api/schedules')
        .set(admin)
        .send({
          optometristId: doctorId,
          branchId: PASAY,
          dayOfWeek: 1,
          startTime: '09:00',
          endTime: '11:00',
          slotMinutes: 30,
        })
        .expect(201);
      await register({ privacyConsent: true }).expect(201);
      patient = await bearer(app, '09171230000', 'patient-pass');

      const booked = await http()
        .post('/api/appointments')
        .set(patient)
        .send({ branchId: PASAY, startsAt: at('09:30') })
        .expect(201);

      const [note] = await inbox(staff, 'online_booking');
      expect(note.body).toContain('Pat Santos booked');
      expect(note.data).toMatchObject({
        appointmentId: booked.body.id,
        branchId: PASAY,
      });
      expect(await inbox(admin, 'online_booking')).toHaveLength(1);
      expect(await inbox(taguigStaff)).toHaveLength(0);
      // Staff notices are in-app only; the patient isn't told about it.
      expect(await inbox(patient, 'online_booking')).toHaveLength(0);

      // Moving it themselves tells staff too.
      await http()
        .patch(`/api/appointments/${booked.body.id}/reschedule`)
        .set(patient)
        .send({ startsAt: at('10:00') })
        .expect(200);
      const notes = await inbox(staff, 'online_booking');
      expect(notes).toHaveLength(2);
      expect(notes[0].body).toContain('moved their visit');
    });

    it('low stock: one notice when a sale or adjustment reaches the reorder level', async () => {
      const frame = await http()
        .post('/api/products')
        .set(admin)
        .send({ sku: 'FR-1', name: 'Wayfarer', category: 'frame', price: 1000 })
        .expect(201);
      await http()
        .post('/api/inventory/receive')
        .set(admin)
        .send({ branchId: PASAY, productId: frame.body.id, quantity: 4 })
        .expect(200);
      await http()
        .put('/api/inventory/reorder-level')
        .set(admin)
        .send({ branchId: PASAY, productId: frame.body.id, reorderLevel: 2 })
        .expect(200);

      const patientFile = await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName: 'Buyer' })
        .expect(201);
      const sell = async () => {
        const o = await http()
          .post('/api/orders')
          .set(staff)
          .send({
            patientId: patientFile.body.id,
            branchId: PASAY,
            items: [{ productId: frame.body.id, quantity: 1 }],
          })
          .expect(201);
        await http()
          .post(`/api/orders/${o.body.id}/confirm`)
          .set(staff)
          .send({})
          .expect(200);
      };

      await sell(); // 4 → 3: still fine
      expect(await inbox(staff, 'low_stock')).toHaveLength(0);
      await sell(); // 3 → 2: reaches the level
      const [note] = await inbox(staff, 'low_stock');
      expect(note.body).toBe('Wayfarer (FR-1) is down to 2 at MRB Pasay.');
      expect(note.data).toEqual({ productId: frame.body.id, branchId: PASAY });
      expect(await inbox(admin, 'low_stock')).toHaveLength(1);
      expect(await inbox(taguigStaff)).toHaveLength(0);

      // Already low: no repeat for each sale.
      await http()
        .post('/api/inventory/adjust')
        .set(staff)
        .send({
          branchId: PASAY,
          productId: frame.body.id,
          quantityChange: -1,
          reason: 'Broken',
        })
        .expect(200);
      expect(await inbox(staff, 'low_stock')).toHaveLength(1);
    });
  });

  it('shades are their own category and keep frame details', async () => {
    const res = await http()
      .post('/api/products')
      .set(admin)
      .send({
        sku: 'SH-1',
        name: 'Aviator',
        category: 'shades',
        price: 1500,
        frameColor: 'Gold',
        frameShape: 'Aviator',
      })
      .expect(201);
    expect(res.body.category).toBe('shades');
    expect(res.body.frame).toMatchObject({
      frameColor: 'Gold',
      frameShape: 'Aviator',
    });
    const list = await http()
      .get('/api/products?category=shades')
      .set(staff)
      .expect(200);
    expect(list.body.items.map((p: { sku: string }) => p.sku)).toEqual([
      'SH-1',
    ]);
  });
});
