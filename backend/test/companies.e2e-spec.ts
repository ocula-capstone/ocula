import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { hashPassword } from './../src/common/password.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';
const TAGUIG = '22222222-2222-4222-8222-222222222222';
const MISSING = '99999999-9999-4999-8999-999999999999';

describe('Companies and field work (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let admin: { Authorization: string };
  let staff: { Authorization: string };
  let taguigStaff: { Authorization: string };
  let doctor: { Authorization: string };
  let doctorId: string;

  const http = () => request(app.getHttpServer());
  const addCompany = async (name: string) =>
    (await http().post('/api/companies').set(staff).send({ name }).expect(201))
      .body as { id: string; name: string };
  const addPatient = async (fullName: string, companyId?: string) =>
    (
      await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName, ...(companyId ? { companyId } : {}) })
        .expect(201)
    ).body as { id: string; company: { id: string; name: string } | null };
  const checkIn = (body: Record<string, unknown>, who = staff) =>
    http()
      .post('/api/field-work/check-in')
      .set(who)
      .send({ branchId: PASAY, ...body });
  const queue = (companyId: string, who = staff) =>
    http().get('/api/field-work/queue').query({ companyId }).set(who);

  beforeEach(async () => {
    db = createFakePrisma();
    db.addBranch({ id: PASAY, code: 'PASAY', name: 'MRB Pasay' });
    db.addBranch({ id: TAGUIG, code: 'TAGUIG', name: 'MRB Taguig' });
    const add = async (
      email: string,
      role: 'admin' | 'staff' | 'optometrist',
      branches: string[],
    ) =>
      db.addUser(
        { email, passwordHash: await hashPassword('secret-pass'), role },
        branches,
      );
    await add('admin@mrb.test', 'admin', []);
    await add('staff@mrb.test', 'staff', [PASAY]);
    await add('taguig@mrb.test', 'staff', [TAGUIG]);
    doctorId = (await add('doc@mrb.test', 'optometrist', [PASAY])).id;
    app = await createTestApp(db);
    admin = await bearer(app, 'admin@mrb.test', 'secret-pass');
    staff = await bearer(app, 'staff@mrb.test', 'secret-pass');
    taguigStaff = await bearer(app, 'taguig@mrb.test', 'secret-pass');
    doctor = await bearer(app, 'doc@mrb.test', 'secret-pass');
  });

  afterEach(async () => {
    await app.close();
  });

  describe('company list', () => {
    it('staff add a company; the same name again is refused with the existing one', async () => {
      const acme = await addCompany('  Acme   Corp ');
      expect(acme).toMatchObject({ name: 'Acme Corp', patientCount: 0 });

      const again = await http()
        .post('/api/companies')
        .set(staff)
        .send({ name: 'ACME corp.' })
        .expect(409);
      expect(again.body.error.code).toBe('company_exists');
      expect(again.body.error.existing).toEqual({
        id: acme.id,
        name: 'Acme Corp',
      });
      expect(db.auditLogs.some((a) => a.action === 'company.create')).toBe(
        true,
      );
    });

    it('checks the name and who may add', async () => {
      const blank = await http()
        .post('/api/companies')
        .set(staff)
        .send({ name: ' ' })
        .expect(422);
      expect(blank.body.error.fields.name).toBeDefined();
      const dots = await http()
        .post('/api/companies')
        .set(staff)
        .send({ name: '...' })
        .expect(422);
      expect(dots.body.error.fields.name).toBe('Enter the company name.');
      await http()
        .post('/api/companies')
        .set(doctor)
        .send({ name: 'Acme' })
        .expect(403);
      await http().post('/api/companies').send({ name: 'Acme' }).expect(401);
    });

    it('lists companies with patient counts, by name or by most patients', async () => {
      const acme = await addCompany('Acme Corp');
      const zeta = await addCompany('Zeta Foods');
      await addPatient('Ana', zeta.id);
      await addPatient('Ben', zeta.id);
      await addPatient('Cora', acme.id);

      const byName = await http().get('/api/companies').set(doctor).expect(200);
      expect(byName.body.total).toBe(2);
      expect(
        byName.body.items.map((c: { name: string; patientCount: number }) => [
          c.name,
          c.patientCount,
        ]),
      ).toEqual([
        ['Acme Corp', 1],
        ['Zeta Foods', 2],
      ]);

      const byPatients = await http()
        .get('/api/companies?sort=patients')
        .set(staff)
        .expect(200);
      expect(byPatients.body.items[0].name).toBe('Zeta Foods');

      const search = await http()
        .get('/api/companies?search=zet')
        .set(staff)
        .expect(200);
      expect(search.body.items.map((c: { id: string }) => c.id)).toEqual([
        zeta.id,
      ]);

      const one = await http()
        .get(`/api/companies/${zeta.id}`)
        .set(staff)
        .expect(200);
      expect(one.body.patientCount).toBe(2);
      await http().get(`/api/companies/${MISSING}`).set(staff).expect(404);
      await http().get('/api/companies?sort=size').set(staff).expect(422);
    });

    it('admin renames; staff may not; a name already used is refused', async () => {
      const acme = await addCompany('Acme Corp');
      await addCompany('Zeta Foods');
      const renamed = await http()
        .patch(`/api/companies/${acme.id}`)
        .set(admin)
        .send({ name: 'Acme Corporation' })
        .expect(200);
      expect(renamed.body.name).toBe('Acme Corporation');
      await http()
        .patch(`/api/companies/${acme.id}`)
        .set(staff)
        .send({ name: 'X' })
        .expect(403);
      const taken = await http()
        .patch(`/api/companies/${acme.id}`)
        .set(admin)
        .send({ name: 'zeta foods' })
        .expect(409);
      expect(taken.body.error.code).toBe('company_exists');
      // Fixing only the spelling of the same company is fine.
      await http()
        .patch(`/api/companies/${acme.id}`)
        .set(admin)
        .send({ name: 'ACME Corporation' })
        .expect(200);
    });

    it('admin merges a duplicate: patients and field visits move over', async () => {
      const keep = await addCompany('Acme Corp');
      const dupe = await addCompany('Acme Corporation');
      const ana = await addPatient('Ana', dupe.id);
      await addPatient('Ben', keep.id);
      await checkIn({ companyId: dupe.id, patientId: ana.id }).expect(201);

      await http()
        .post(`/api/companies/${dupe.id}/merge`)
        .set(staff)
        .send({ intoId: keep.id })
        .expect(403);
      const same = await http()
        .post(`/api/companies/${keep.id}/merge`)
        .set(admin)
        .send({ intoId: keep.id })
        .expect(422);
      expect(same.body.error.fields.intoId).toBeDefined();
      await http()
        .post(`/api/companies/${dupe.id}/merge`)
        .set(admin)
        .send({ intoId: MISSING })
        .expect(422);

      const merged = await http()
        .post(`/api/companies/${dupe.id}/merge`)
        .set(admin)
        .send({ intoId: keep.id })
        .expect(200);
      expect(merged.body).toMatchObject({ id: keep.id, patientCount: 2 });
      await http().get(`/api/companies/${dupe.id}`).set(admin).expect(404);
      const file = await http()
        .get(`/api/patients/${ana.id}`)
        .set(staff)
        .expect(200);
      expect(file.body.company).toEqual({ id: keep.id, name: 'Acme Corp' });
      expect(db.appointments[0].companyId).toBe(keep.id);
      expect(db.auditLogs.some((a) => a.action === 'company.merge')).toBe(true);
    });

    it('admin deletes only an unused company', async () => {
      const used = await addCompany('Acme Corp');
      const unused = await addCompany('Typo Co');
      await addPatient('Ana', used.id);
      const inUse = await http()
        .delete(`/api/companies/${used.id}`)
        .set(admin)
        .expect(409);
      expect(inUse.body.error.code).toBe('company_in_use');
      await http().delete(`/api/companies/${unused.id}`).set(staff).expect(403);
      await http().delete(`/api/companies/${unused.id}`).set(admin).expect(204);
      await http().delete(`/api/companies/${unused.id}`).set(admin).expect(404);
    });
  });

  describe('public search and sign-up', () => {
    it('finds up to 5 companies from 3 letters, without a login', async () => {
      for (const name of [
        'Bank of Acme',
        'Acme Corp',
        'Acme Foods',
        'Acme Labs',
        'Acme Motors',
        'Acme Steel',
        'Zeta',
      ])
        await addCompany(name);
      const res = await http()
        .get('/api/catalog/companies?search=acm')
        .expect(200);
      expect(res.body).toHaveLength(5);
      expect(res.body[0]).toEqual({
        id: expect.any(String),
        name: 'Acme Corp',
      });
      expect(res.body.map((c: { name: string }) => c.name)).not.toContain(
        'Bank of Acme',
      );

      const short = await http()
        .get('/api/catalog/companies?search=ac')
        .expect(422);
      expect(short.body.error.fields.search).toBe('Type at least 3 letters.');
      await http().get('/api/catalog/companies').expect(422);
    });

    it('limits searches per network address', async () => {
      for (let i = 0; i < 59; i++)
        await http().get('/api/catalog/companies?search=acm').expect(200);
      await http().get('/api/catalog/companies?search=acm').expect(200); // the 60th locks
      const locked = await http()
        .get('/api/catalog/companies?search=acm')
        .expect(429);
      expect(locked.body.error.code).toBe('too_many_attempts');
    });

    it('a company employee signs up with the company picked from the search', async () => {
      const acme = await addCompany('Acme Corp');
      const body = {
        privacyConsent: true,
        phone: '09170000001',
        birthDate: '1990-01-01',
        password: 'patient-pass',
        fullName: 'Juan Dela Cruz',
      };
      await http()
        .post('/api/auth/register')
        .send({ ...body, companyId: MISSING })
        .expect(422);
      await http()
        .post('/api/auth/register')
        .send({ ...body, companyId: 'acme' })
        .expect(422);
      await http()
        .post('/api/auth/register')
        .send({ ...body, companyId: acme.id })
        .expect(201);
      const me = await bearer(app, '09170000001', 'patient-pass');
      const file = await http().get('/api/me/patient').set(me).expect(200);
      expect(file.body).toMatchObject({
        company: { id: acme.id, name: 'Acme Corp' },
        companyName: 'Acme Corp',
      });

      // A walk-in sign-up has no company.
      await http()
        .post('/api/auth/register')
        .send({ ...body, phone: '09170000002' })
        .expect(201);
      const walkIn = await bearer(app, '09170000002', 'patient-pass');
      expect(
        (await http().get('/api/me/patient').set(walkIn).expect(200)).body
          .company,
      ).toBeNull();
    });

    it('a patient may pick a listed company but not add one', async () => {
      const acme = await addCompany('Acme Corp');
      await http()
        .post('/api/auth/register')
        .send({
          privacyConsent: true,
          phone: '09170000001',
          birthDate: '1990-01-01',
          password: 'patient-pass',
          fullName: 'Juan',
        })
        .expect(201);
      const me = await bearer(app, '09170000001', 'patient-pass');
      const unknown = await http()
        .patch('/api/me/patient')
        .set(me)
        .send({ companyName: 'New Co' })
        .expect(422);
      expect(unknown.body.error.fields.companyName).toMatch(
        /Ask the clinic staff/,
      );
      expect(db.companies).toHaveLength(1);
      const typed = await http()
        .patch('/api/me/patient')
        .set(me)
        .send({ companyName: 'acme corp' })
        .expect(200);
      expect(typed.body.company.id).toBe(acme.id);
      const cleared = await http()
        .patch('/api/me/patient')
        .set(me)
        .send({ companyId: null })
        .expect(200);
      expect(cleared.body.company).toBeNull();
      await http()
        .patch('/api/me/patient')
        .set(me)
        .send({ companyId: acme.id })
        .expect(200);
    });
  });

  describe('patients', () => {
    it('staff link a file by companyId, or by a typed name (added when missing)', async () => {
      const acme = await addCompany('Acme Corp');
      const linked = await addPatient('Ana', acme.id);
      expect(linked.company).toEqual({ id: acme.id, name: 'Acme Corp' });
      await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName: 'X', companyId: MISSING })
        .expect(422);

      const typed = await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName: 'Ben', companyName: 'ACME corp' })
        .expect(201);
      expect(typed.body.company.id).toBe(acme.id);
      const fresh = await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName: 'Cora', companyName: 'Zeta Foods' })
        .expect(201);
      expect(fresh.body.companyName).toBe('Zeta Foods');
      expect(db.companies).toHaveLength(2);

      const moved = await http()
        .patch(`/api/patients/${linked.id}`)
        .set(staff)
        .send({ companyId: fresh.body.company.id })
        .expect(200);
      expect(moved.body.companyName).toBe('Zeta Foods');
      const log = db.auditLogs.find((a) => a.action === 'patient.update');
      expect(log?.data).toMatchObject({
        companyName: { from: 'Acme Corp', to: 'Zeta Foods' },
      });
      const cleared = await http()
        .patch(`/api/patients/${linked.id}`)
        .set(staff)
        .send({ companyId: '' })
        .expect(200);
      expect(cleared.body.company).toBeNull();
    });

    it('filters walk-ins and company patients', async () => {
      const acme = await addCompany('Acme Corp');
      const zeta = await addCompany('Zeta Foods');
      await addPatient('Ana', acme.id);
      await addPatient('Ben', zeta.id);
      await addPatient('Walk In');
      const names = async (q: string) =>
        (
          await http().get(`/api/patients?${q}`).set(staff).expect(200)
        ).body.items.map((p: { fullName: string }) => p.fullName);
      expect(await names('hasCompany=true')).toEqual(['Ana', 'Ben']);
      expect(await names('hasCompany=false')).toEqual(['Walk In']);
      expect(await names(`companyId=${zeta.id}`)).toEqual(['Ben']);
      expect(await names('companyName=acme%20corp')).toEqual(['Ana']);
      expect(await names('companyName=Nobody')).toEqual([]);
      await http().get('/api/patients?companyId=acme').set(staff).expect(422);
    });
  });

  describe('legacy company_name column', () => {
    const stored = (id: string) =>
      (db.patients.find((p) => p.id === id) as { companyName: unknown })
        .companyName;

    it('follows the company link everywhere it changes', async () => {
      const acme = await addCompany('Acme Corp');
      const zeta = await addCompany('Zeta Foods');

      const ana = await addPatient('Ana', acme.id);
      expect(stored(ana.id)).toBe('Acme Corp');
      const typed = await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName: 'Ben', companyName: 'ACME corp.' })
        .expect(201);
      expect(stored(typed.body.id)).toBe('Acme Corp');
      await http()
        .patch(`/api/patients/${typed.body.id}`)
        .set(staff)
        .send({ companyId: null })
        .expect(200);
      expect(stored(typed.body.id)).toBeNull();

      await http()
        .patch(`/api/companies/${acme.id}`)
        .set(admin)
        .send({ name: 'Acme Corporation' })
        .expect(200);
      expect(stored(ana.id)).toBe('Acme Corporation');

      await http()
        .post(`/api/companies/${acme.id}/merge`)
        .set(admin)
        .send({ intoId: zeta.id })
        .expect(200);
      expect(stored(ana.id)).toBe('Zeta Foods');

      const walkIn = await addPatient('Walk In');
      await checkIn({ companyId: zeta.id, patientId: walkIn.id }).expect(201);
      expect(stored(walkIn.id)).toBe('Zeta Foods');

      await http()
        .post('/api/auth/register')
        .send({
          privacyConsent: true,
          phone: '09170000009',
          birthDate: '1990-01-01',
          password: 'patient-pass',
          fullName: 'Cora',
          companyId: zeta.id,
        })
        .expect(201);
      const cora = db.patients.find((p) => p.fullName === 'Cora')!;
      expect(stored(cora.id)).toBe('Zeta Foods');
    });
  });

  describe('field work', () => {
    it('employees show as registered until checked in; check-in starts a field visit', async () => {
      const acme = await addCompany('Acme Corp');
      const ana = await addPatient('Ana', acme.id);
      const ben = await addPatient('Ben', acme.id);

      const before = await queue(acme.id).expect(200);
      expect(before.body.company).toEqual({ id: acme.id, name: 'Acme Corp' });
      expect(before.body.counts).toEqual({
        registered: 2,
        waiting: 0,
        in_exam: 0,
        done: 0,
        total: 2,
      });
      expect(before.body.items[0]).toMatchObject({
        queueStatus: 'registered',
        appointment: null,
        patient: { fullName: 'Ana', code: expect.stringMatching(/^P-/) },
      });

      const visit = await checkIn({
        companyId: acme.id,
        patientId: ben.id,
        optometristId: doctorId,
      }).expect(201);
      expect(visit.body).toMatchObject({
        status: 'checked_in',
        source: 'field_visit',
        company: { id: acme.id, name: 'Acme Corp' },
        branch: { id: PASAY },
        optometrist: { id: doctorId },
      });
      expect(
        db.auditLogs.some((a) => a.action === 'appointment.field_check_in'),
      ).toBe(true);

      const after = await queue(acme.id, doctor).expect(200);
      expect(
        after.body.items.map(
          (i: { patient: { fullName: string }; queueStatus: string }) => [
            i.patient.fullName,
            i.queueStatus,
          ],
        ),
      ).toEqual([
        ['Ben', 'waiting'],
        ['Ana', 'registered'],
      ]);

      // The exam moves the visit on; the queue follows.
      db.appointments[0].status = 'in_exam';
      expect((await queue(acme.id).expect(200)).body.items[0].queueStatus).toBe(
        'in_exam',
      );
      db.appointments[0].status = 'exam_done';
      const done = await queue(acme.id).expect(200);
      expect(
        done.body.items.map((i: { queueStatus: string }) => i.queueStatus),
      ).toEqual(['registered', 'done']);
      expect(done.body.counts).toMatchObject({ registered: 1, done: 1 });

      // Field visits show on the branch's appointment list too.
      const list = await http().get('/api/appointments').set(staff).expect(200);
      expect(list.body.items[0]).toMatchObject({
        source: 'field_visit',
        company: { name: 'Acme Corp' },
      });
      expect(ana.id).toBeDefined();
    });

    it('a patient is checked in once a day, only for their own company', async () => {
      const acme = await addCompany('Acme Corp');
      const zeta = await addCompany('Zeta Foods');
      const ana = await addPatient('Ana', acme.id);
      await checkIn({ companyId: acme.id, patientId: ana.id }).expect(201);
      const twice = await checkIn({
        companyId: acme.id,
        patientId: ana.id,
      }).expect(409);
      expect(twice.body.error.code).toBe('already_checked_in');
      const other = await checkIn({
        companyId: zeta.id,
        patientId: (await addPatient('Ben', acme.id)).id,
      }).expect(409);
      expect(other.body.error.code).toBe('other_company');
    });

    it('a walk-in file without a company is linked to the site at check-in', async () => {
      const acme = await addCompany('Acme Corp');
      const walkIn = await addPatient('Walk In');
      await checkIn({ companyId: acme.id, patientId: walkIn.id }).expect(201);
      const file = await http()
        .get(`/api/patients/${walkIn.id}`)
        .set(staff)
        .expect(200);
      expect(file.body.company).toEqual({ id: acme.id, name: 'Acme Corp' });
    });

    it('checks roles, branches and fields', async () => {
      const acme = await addCompany('Acme Corp');
      const ana = await addPatient('Ana', acme.id);
      await checkIn({ companyId: acme.id, patientId: ana.id }, doctor).expect(
        403,
      );
      const forbidden = await checkIn(
        { companyId: acme.id, patientId: ana.id },
        taguigStaff,
      ).expect(403);
      expect(forbidden.body.error.code).toBe('branch_forbidden');
      await checkIn({ companyId: MISSING, patientId: ana.id }).expect(422);
      await checkIn({ companyId: acme.id, patientId: MISSING }).expect(422);
      const doc = await checkIn({
        companyId: acme.id,
        patientId: ana.id,
        branchId: PASAY,
        optometristId: MISSING,
      }).expect(422);
      expect(doc.body.error.fields.optometristId).toBeDefined();
      await checkIn({ companyId: acme.id }).expect(422);

      await http().get('/api/field-work/queue').set(staff).expect(422);
      await http()
        .get('/api/field-work/queue')
        .query({ companyId: acme.id, date: '15-12-2026' })
        .set(staff)
        .expect(422);
      await http()
        .get('/api/field-work/queue')
        .query({ companyId: acme.id, branchId: TAGUIG })
        .set(staff)
        .expect(403);
    });

    it("another branch's visits stay out of the queue", async () => {
      const acme = await addCompany('Acme Corp');
      const ana = await addPatient('Ana', acme.id);
      await checkIn({ companyId: acme.id, patientId: ana.id }).expect(201);
      const taguig = await queue(acme.id, taguigStaff).expect(200);
      expect(taguig.body.items[0]).toMatchObject({
        queueStatus: 'registered',
        appointment: null,
      });
      const all = await queue(acme.id, admin).expect(200);
      expect(all.body.items[0].queueStatus).toBe('waiting');
    });
  });
});
