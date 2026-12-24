import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { clinicDateOf } from './../src/common/clinic-time.js';
import { hashPassword } from './../src/common/password.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';
const TAGUIG = '22222222-2222-4222-8222-222222222222';

type Auth = { Authorization: string };

describe('Eye exams and prescriptions (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let admin: Auth;
  let staff: Auth;
  let doctor: Auth;
  let doctor2: Auth;
  let patient: Auth;
  let noFilePatient: Auth;
  let patientId: string;

  const http = () => request(app.getHttpServer());
  const newExam = (body: Record<string, unknown> = {}, as: Auth = doctor) =>
    http()
      .post('/api/exams')
      .set(as)
      .send({ patientId, branchId: PASAY, ...body });
  const addAppointment = (
    status: string,
    overrides: Record<string, unknown> = {},
  ) => {
    const row = {
      id: randomUUID(),
      patientId,
      branchId: PASAY,
      optometristId: null,
      status,
      source: 'walk_in',
      startsAt: new Date(),
      endsAt: new Date(Date.now() + 30 * 60_000),
      ...overrides,
    };
    db.appointments.push(row);
    return row.id;
  };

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
        email: 'doc@mrb.test',
        passwordHash: pw,
        role: 'optometrist',
        fullName: 'Dr. Cruz',
      },
      [PASAY],
    );
    db.addUser(
      {
        email: 'doc2@mrb.test',
        passwordHash: pw,
        role: 'optometrist',
        fullName: 'Dr. Lim',
      },
      [PASAY, TAGUIG],
    );
    db.addUser({
      email: 'nofile@mrb.test',
      passwordHash: pw,
      role: 'patient',
      fullName: 'No File',
    });
    app = await createTestApp(db);
    admin = await bearer(app, 'admin@mrb.test', 'password-1');
    staff = await bearer(app, 'staff@mrb.test', 'password-1');
    doctor = await bearer(app, 'doc@mrb.test', 'password-1');
    doctor2 = await bearer(app, 'doc2@mrb.test', 'password-1');
    noFilePatient = await bearer(app, 'nofile@mrb.test', 'password-1');

    await http()
      .post('/api/auth/register')
      .send({
        privacyConsent: true,
        fullName: 'Pat',
        phone: '09171230000',
        password: 'patient-pass',
        birthDate: '1990-01-01',
      })
      .expect(201);
    patient = await bearer(app, '09171230000', 'patient-pass');
    patientId = db.patients[0].id;
  });

  afterEach(async () => {
    await app.close();
  });

  it('draft → edit → finalize with a prescription', async () => {
    const created = await newExam({
      chiefComplaint: 'Blurry far vision',
      odSphere: -1.25,
      osSphere: -1,
      pd: 62.5,
    }).expect(201);
    expect(created.body).toMatchObject({
      status: 'draft',
      source: 'manual',
      odSphere: -1.25,
      osSphere: -1,
      odCylinder: null,
      pd: 62.5,
      optometrist: { fullName: 'Dr. Cruz' },
      branch: { code: 'PASAY' },
      patient: { id: patientId, code: 'P-000001', fullName: 'Pat' },
      prescriptions: [],
    });
    const id = created.body.id as string;

    const edited = await http()
      .patch(`/api/exams/${id}`)
      .set(doctor)
      .send({
        odCylinder: -0.5,
        odAxis: 90,
        odVa: '20/20',
        diagnosis: 'Myopia',
      })
      .expect(200);
    expect(edited.body).toMatchObject({
      odCylinder: -0.5,
      odAxis: 90,
      odSphere: -1.25,
    });

    const final = await http()
      .post(`/api/exams/${id}/finalize`)
      .set(doctor)
      .send({ createPrescription: true, notes: 'Wear full time' })
      .expect(200);
    const today = clinicDateOf(new Date());
    const nextYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
    expect(final.body).toMatchObject({
      status: 'final',
      verifiedBy: { fullName: 'Dr. Cruz' },
    });
    expect(final.body.verifiedAt).toBeTruthy();
    expect(final.body.prescriptions).toHaveLength(1);
    expect(final.body.prescriptions[0]).toMatchObject({
      examId: id,
      type: 'spectacles',
      odSphere: -1.25,
      odCylinder: -0.5,
      odAxis: 90,
      osSphere: -1,
      pd: 62.5,
      expiresAt: nextYear,
      isExpired: false,
      issuedBy: { fullName: 'Dr. Cruz' },
      prescribedBy: { fullName: 'Dr. Cruz' },
    });
    expect(final.body).toMatchObject({
      createdBy: { fullName: 'Dr. Cruz' },
      updatedBy: { fullName: 'Dr. Cruz' },
    });

    const rxList = await http()
      .get(`/api/prescriptions?examId=${id}`)
      .set(staff)
      .expect(200);
    expect(rxList.body.total).toBe(1);
    await http()
      .get(`/api/prescriptions/${rxList.body.items[0].id as string}`)
      .set(staff)
      .expect(200);

    expect(db.auditLogs.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'exam.create',
        'exam.update',
        'exam.finalize',
        'prescription.create',
      ]),
    );

    // A correction is a new prescription; there is no edit or delete.
    await http()
      .post('/api/prescriptions')
      .set(doctor2)
      .send({ examId: id, type: 'contact_lens', expiresAt: '2027-06-30' })
      .expect(201);
    const mine = await http()
      .get('/api/me/prescriptions')
      .set(patient)
      .expect(200);
    expect(mine.body).toHaveLength(2);
    expect(mine.body[0]).toMatchObject({
      type: 'contact_lens',
      expiresAt: '2027-06-30',
    });
    // Notes are instructions for the patient, so they are shown.
    expect(mine.body[0].notes).toBeNull();
    expect(mine.body[1].notes).toBe('Wear full time');
    expect(mine.body[1].prescribedBy).toBe('Dr. Cruz');
    expect(mine.body[1]).not.toHaveProperty('issuedBy');
    expect(mine.body[1]).not.toHaveProperty('patient');
    await http()
      .delete(`/api/prescriptions/${mine.body[0].id as string}`)
      .set(doctor)
      .expect(404);
  });

  it('finalizes without a prescription and deletes drafts', async () => {
    const a = await newExam({ odSphere: 0, osSphere: 0.25 }).expect(201);
    const final = await http()
      .post(`/api/exams/${a.body.id as string}/finalize`)
      .set(doctor)
      .send({})
      .expect(200);
    expect(final.body.prescriptions).toEqual([]);

    const b = await newExam().expect(201);
    await http()
      .delete(`/api/exams/${b.body.id as string}`)
      .set(doctor)
      .expect(204);
    await http()
      .get(`/api/exams/${b.body.id as string}`)
      .set(doctor)
      .expect(404);
    expect(db.auditLogs.some((x) => x.action === 'exam.delete')).toBe(true);
  });

  describe('error codes', () => {
    it('anyone at the branch edits a draft; other branches cannot see it; exam_final', async () => {
      const draft = await newExam({ odSphere: -1, osSphere: -1 }).expect(201);
      const id = draft.body.id as string;
      const edited = await http()
        .patch(`/api/exams/${id}`)
        .set(staff)
        .send({ diagnosis: 'Myopia' })
        .expect(200);
      expect(edited.body).toMatchObject({
        createdBy: { fullName: 'Dr. Cruz' },
        updatedBy: { fullName: 'Ana' },
      });
      await http()
        .patch(`/api/exams/${id}`)
        .set(doctor2)
        .send({ recommendations: 'Recheck in 1 year' })
        .expect(200);

      const pw = await hashPassword('password-1');
      db.addUser(
        {
          email: 'tg@mrb.test',
          passwordHash: pw,
          role: 'staff',
          fullName: 'Tina',
        },
        [TAGUIG],
      );
      const taguigStaff = await bearer(app, 'tg@mrb.test', 'password-1');
      for (const call of [
        http().get(`/api/exams/${id}`).set(taguigStaff),
        http()
          .patch(`/api/exams/${id}`)
          .set(taguigStaff)
          .send({ diagnosis: 'x' }),
        http().delete(`/api/exams/${id}`).set(taguigStaff),
        http().post(`/api/exams/${id}/finalize`).set(taguigStaff).send({}),
      ]) {
        await call.expect(404);
      }

      await http()
        .post(`/api/exams/${id}/finalize`)
        .set(doctor)
        .send({})
        .expect(200);
      for (const call of [
        http().patch(`/api/exams/${id}`).set(staff).send({ diagnosis: 'x' }),
        http().delete(`/api/exams/${id}`).set(doctor),
        http().post(`/api/exams/${id}/finalize`).set(doctor).send({}),
      ]) {
        const res = await call.expect(409);
        expect(res.body.error.code).toBe('exam_final');
      }
      // Final exams are shared, so Taguig can read it now.
      await http().get(`/api/exams/${id}`).set(taguigStaff).expect(200);
    });

    it('links an exam to a checked-in visit only once', async () => {
      const visit = addAppointment('checked_in');
      await newExam({ appointmentId: visit }).expect(201);
      const again = await newExam({ appointmentId: visit }).expect(409);
      expect(again.body.error.code).toBe('appointment_has_exam');

      await newExam({ appointmentId: addAppointment('completed') }).expect(201);

      const early = await newExam({
        appointmentId: addAppointment('confirmed'),
      }).expect(409);
      expect(early.body.error.code).toBe('invalid_status');

      const elsewhere = await newExam({
        appointmentId: addAppointment('checked_in', { branchId: TAGUIG }),
      }).expect(422);
      expect(elsewhere.body.error.fields).toHaveProperty('appointmentId');
    });

    it('visit flow: checked_in → in_exam (exam started) → exam_done (prescription) → completed', async () => {
      const status = (id: string) =>
        db.appointments.find((a) => a.id === id)!.status;
      const visit = addAppointment('checked_in');
      const exam = await newExam({
        appointmentId: visit,
        chiefComplaint: 'Headache',
      }).expect(201);
      // Starting the exam moves the visit on, even before any reading.
      expect(status(visit)).toBe('in_exam');

      await http()
        .patch(`/api/exams/${exam.body.id as string}`)
        .set(staff)
        .send({ odSphere: -1 })
        .expect(200);
      expect(status(visit)).toBe('in_exam');

      const early = await http()
        .post(`/api/appointments/${visit}/complete`)
        .set(staff)
        .expect(409);
      expect(early.body.error.code).toBe('invalid_status');

      await http()
        .post('/api/prescriptions')
        .set(doctor)
        .send({ examId: exam.body.id, odSphere: -1, osSphere: -0.75 })
        .expect(201);
      expect(status(visit)).toBe('exam_done');

      const done = await http()
        .post(`/api/appointments/${visit}/complete`)
        .set(staff)
        .expect(200);
      expect(done.body.status).toBe('completed');

      // Typed numbers at create also start the exam; finalize without a prescription ends it.
      const visit2 = addAppointment('checked_in');
      const exam2 = await newExam({
        appointmentId: visit2,
        odSphere: 0,
        osSphere: 0,
      }).expect(201);
      expect(status(visit2)).toBe('in_exam');
      await http()
        .post(`/api/exams/${exam2.body.id as string}/finalize`)
        .set(doctor)
        .send({})
        .expect(200);
      expect(status(visit2)).toBe('exam_done');
    });

    it('saving the prescription for a draft finalizes the exam, with its own final numbers', async () => {
      const draft = await newExam({ odSphere: -1, osSphere: -1 }).expect(201);
      const res = await http()
        .post('/api/prescriptions')
        .set(doctor)
        .send({
          examId: draft.body.id,
          odSphere: -1.25,
          osSphere: -1.5,
          pd: 63,
        })
        .expect(201);
      expect(res.body).toMatchObject({
        examId: draft.body.id,
        odSphere: -1.25,
        osSphere: -1.5,
        odCylinder: null,
        pd: 63,
        prescribedBy: { fullName: 'Dr. Cruz' },
      });
      const exam = await http()
        .get(`/api/exams/${draft.body.id as string}`)
        .set(staff)
        .expect(200);
      // The exam keeps the machine reading; the prescription holds the final numbers.
      expect(exam.body).toMatchObject({
        status: 'final',
        odSphere: -1,
        verifiedBy: { fullName: 'Dr. Cruz' },
      });
      expect(db.auditLogs.some((a) => a.action === 'exam.finalize')).toBe(true);
    });

    it('finalize needs both spheres', async () => {
      const draft = await newExam({ odSphere: -1 }).expect(201);
      const res = await http()
        .post(`/api/exams/${draft.body.id as string}/finalize`)
        .set(doctor)
        .send({})
        .expect(422);
      expect(res.body.error.code).toBe('validation_failed');
      expect(Object.keys(res.body.error.fields)).toEqual(['osSphere']);
    });
  });

  describe('corrections', () => {
    const lastAudit = (action: string) =>
      db.auditLogs.filter((a) => a.action === action).at(-1);
    const finalExam = async () => {
      const res = await newExam({
        odSphere: -1,
        osSphere: -1,
        odVa: '20/40',
      }).expect(201);
      const id = res.body.id as string;
      const final = await http()
        .post(`/api/exams/${id}/finalize`)
        .set(doctor)
        .send({ createPrescription: true })
        .expect(200);
      return { id, rxId: final.body.prescriptions[0].id as string };
    };

    it('an optometrist and the admin correct a final exam, logged with before and after', async () => {
      const { id } = await finalExam();
      const res = await http()
        .patch(`/api/exams/${id}`)
        .set(doctor)
        .send({ odSphere: -1.5, osSphere: -1, odVa: '20/20' })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'final',
        odSphere: -1.5,
        updatedBy: { fullName: 'Dr. Cruz' },
        verifiedBy: { fullName: 'Dr. Cruz' },
      });
      // The prescription keeps its own numbers.
      expect(res.body.prescriptions[0].odSphere).toBe(-1);
      const doctorId = db.users.find((u) => u.email === 'doc@mrb.test')!.id;
      expect(lastAudit('exam.update')).toMatchObject({
        userId: doctorId,
        entityId: id,
        data: {
          odSphere: { from: -1, to: -1.5 },
          odVa: { from: '20/40', to: '20/20' },
        },
      });
      expect(lastAudit('exam.update')!.data).not.toHaveProperty('osSphere');

      await http()
        .patch(`/api/exams/${id}`)
        .set(admin)
        .send({ diagnosis: 'Myopia' })
        .expect(200);
      expect(lastAudit('exam.update')!.data).toEqual({
        diagnosis: { from: null, to: 'Myopia' },
      });

      // Nothing changed: nothing logged.
      const count = db.auditLogs.length;
      await http()
        .patch(`/api/exams/${id}`)
        .set(doctor)
        .send({ odSphere: -1.5 })
        .expect(200);
      expect(db.auditLogs).toHaveLength(count);
    });

    it('a final exam keeps both spheres; the admin cannot edit drafts; other branches cannot correct', async () => {
      const { id } = await finalExam();
      const empty = await http()
        .patch(`/api/exams/${id}`)
        .set(doctor)
        .send({ odSphere: null })
        .expect(422);
      expect(empty.body.error.fields).toHaveProperty('odSphere');

      const draft = await newExam().expect(201);
      await http()
        .patch(`/api/exams/${draft.body.id as string}`)
        .set(admin)
        .send({ diagnosis: 'x' })
        .expect(403);

      db.addUser(
        {
          email: 'tgdoc@mrb.test',
          passwordHash: await hashPassword('password-1'),
          role: 'optometrist',
          fullName: 'Dr. Tan',
        },
        [TAGUIG],
      );
      const other = await bearer(app, 'tgdoc@mrb.test', 'password-1');
      const { id: id2, rxId } = await finalExam();
      for (const call of [
        http().patch(`/api/exams/${id2}`).set(other).send({ diagnosis: 'x' }),
        http()
          .patch(`/api/prescriptions/${rxId}`)
          .set(other)
          .send({ notes: 'x' }),
      ]) {
        const res = await call.expect(403);
        expect(res.body.error.code).toBe('branch_forbidden');
      }
    });

    it('PATCH /prescriptions/:id corrects it, logged with before and after', async () => {
      const { id, rxId } = await finalExam();
      const doc2Id = db.users.find((u) => u.email === 'doc2@mrb.test')!.id;
      const res = await http()
        .patch(`/api/prescriptions/${rxId}`)
        .set(doctor)
        .send({
          odSphere: -1.25,
          odCylinder: -0.5,
          odAxis: 90,
          notes: 'Wear full time',
          expiresAt: '2030-01-31',
          prescribedById: doc2Id,
        })
        .expect(200);
      expect(res.body).toMatchObject({
        id: rxId,
        examId: id,
        odSphere: -1.25,
        osSphere: -1,
        notes: 'Wear full time',
        expiresAt: '2030-01-31',
        prescribedBy: { fullName: 'Dr. Lim' },
      });
      expect(lastAudit('prescription.update')).toMatchObject({
        entityId: rxId,
        data: {
          odSphere: { from: -1, to: -1.25 },
          odAxis: { from: null, to: 90 },
          notes: { from: null, to: 'Wear full time' },
          prescribedBy: { from: 'Dr. Cruz', to: 'Dr. Lim' },
        },
      });
      expect(lastAudit('prescription.update')!.data).not.toHaveProperty(
        'osSphere',
      );
      await http()
        .patch(`/api/prescriptions/${rxId}`)
        .set(admin)
        .send({ notes: null })
        .expect(200);
      expect(lastAudit('prescription.update')!.data).toEqual({
        notes: { from: 'Wear full time', to: null },
      });
    });

    it('prescription edits: roles, 404 and validation', async () => {
      const { rxId } = await finalExam();
      const edit = (body: object, as: Auth = doctor, target = rxId) =>
        http().patch(`/api/prescriptions/${target}`).set(as).send(body);
      await edit({ notes: 'x' }, staff).expect(403);
      await edit({ notes: 'x' }, patient).expect(403);
      await edit({ notes: 'x' }, doctor, randomUUID()).expect(404);
      const staffId = db.users.find((u) => u.email === 'staff@mrb.test')!.id;
      for (const [field, value] of [
        ['odSphere', null],
        ['odCylinder', -0.5], // no axis
        ['type', null],
        ['prescribedById', null],
        ['prescribedById', staffId],
        ['expiresAt', '2027-02-30'],
      ] as const) {
        const res = await edit({ [field]: value }).expect(422);
        expect(res.body.error.code).toBe('validation_failed');
      }
      expect(lastAudit('prescription.update')).toBeUndefined();
    });

    it('deleting a draft puts its visit back to Waiting, and a new exam can start', async () => {
      const visit = addAppointment('checked_in');
      const status = () => db.appointments.find((a) => a.id === visit)!.status;
      const exam = await newExam({ appointmentId: visit }).expect(201);
      expect(status()).toBe('in_exam');
      await http()
        .delete(`/api/exams/${exam.body.id as string}`)
        .set(staff)
        .expect(204);
      expect(status()).toBe('checked_in');
      await newExam({ appointmentId: visit }).expect(201);
      expect(status()).toBe('in_exam');

      // A visit that already moved past the exam stays where it is.
      const done = addAppointment('completed');
      const late = await newExam({ appointmentId: done }).expect(201);
      await http()
        .delete(`/api/exams/${late.body.id as string}`)
        .set(doctor)
        .expect(204);
      expect(db.appointments.find((a) => a.id === done)!.status).toBe(
        'completed',
      );
    });
  });

  describe('outside prescriptions', () => {
    it('records one the patient brought in', async () => {
      const res = await http()
        .post('/api/prescriptions')
        .set(doctor)
        .send({
          patientId,
          type: 'spectacles',
          odSphere: -2,
          osSphere: -2.25,
          osCylinder: -0.75,
          osAxis: 170,
          expiresAt: '2025-01-31',
        })
        .expect(201);
      expect(res.body).toMatchObject({
        examId: null,
        osAxis: 170,
        isExpired: true,
        issuedBy: { fullName: 'Dr. Cruz' },
      });
    });

    it('needs a patient, a type and valid values', async () => {
      const res = await http()
        .post('/api/prescriptions')
        .set(doctor)
        .send({ odCylinder: -1 })
        .expect(422);
      expect(Object.keys(res.body.error.fields).sort()).toEqual(
        ['odAxis', 'odSphere', 'osSphere', 'patientId', 'type'].sort(),
      );
    });
  });

  describe('roles', () => {
    it('staff and optometrists write exams and prescriptions; the admin does not', async () => {
      await newExam({}, admin).expect(403);
      // Staff must name the optometrist; it must be an active optometrist at the branch.
      const noDoctor = await newExam({}, staff).expect(422);
      expect(noDoctor.body.error.fields).toHaveProperty('optometristId');
      const staffId = db.users.find((u) => u.email === 'staff@mrb.test')!.id;
      const notDoctor = await newExam({ optometristId: staffId }, staff).expect(
        422,
      );
      expect(notDoctor.body.error.fields).toHaveProperty('optometristId');
      const doctorId = db.users.find((u) => u.email === 'doc@mrb.test')!.id;
      const byStaff = await newExam(
        { optometristId: doctorId, odSphere: -2, osSphere: -2 },
        staff,
      ).expect(201);
      expect(byStaff.body).toMatchObject({
        optometrist: { fullName: 'Dr. Cruz' },
        createdBy: { fullName: 'Ana' },
      });

      const rxNoDoctor = await http()
        .post('/api/prescriptions')
        .set(staff)
        .send({ examId: byStaff.body.id })
        .expect(422);
      expect(rxNoDoctor.body.error.fields).toHaveProperty('prescribedById');
      const rx = await http()
        .post('/api/prescriptions')
        .set(staff)
        .send({ examId: byStaff.body.id, prescribedById: doctorId })
        .expect(201);
      expect(rx.body).toMatchObject({
        issuedBy: { fullName: 'Ana' },
        prescribedBy: { fullName: 'Dr. Cruz' },
      });

      await http()
        .post('/api/prescriptions')
        .set(admin)
        .send({ patientId, type: 'spectacles', odSphere: 0, osSphere: 0 })
        .expect(403);
    });

    it('patients cannot use the clinic routes', async () => {
      await http().get('/api/exams').set(patient).expect(403);
      await http()
        .post('/api/exams')
        .set(patient)
        .send({ patientId, branchId: PASAY })
        .expect(403);
      await http().get('/api/prescriptions').set(patient).expect(403);
    });
  });

  it('branch_forbidden when the optometrist is not assigned to the branch', async () => {
    const res = await newExam({ branchId: TAGUIG }).expect(403);
    expect(res.body.error.code).toBe('branch_forbidden');
  });

  it('drafts are visible to the admin and to staff and optometrists of their branch', async () => {
    const draft = await newExam({ odSphere: -1, osSphere: -1 }).expect(201);
    const id = draft.body.id as string;
    // A final exam from Taguig is visible to Pasay staff (exams are shared).
    const taguig = await newExam(
      { branchId: TAGUIG, odSphere: 1, osSphere: 1 },
      doctor2,
    ).expect(201);
    await http()
      .post(`/api/exams/${taguig.body.id as string}/finalize`)
      .set(doctor2)
      .send({})
      .expect(200);

    const total = async (as: Auth, q = '') =>
      (await http().get(`/api/exams${q}`).set(as).expect(200)).body
        .total as number;
    expect(await total(doctor)).toBe(2);
    expect(await total(admin)).toBe(2);
    expect(await total(staff)).toBe(2);
    expect(await total(doctor2)).toBe(2);
    expect(await total(doctor2, '?status=draft')).toBe(1);
    expect(await total(admin, `?status=draft&patientId=${patientId}`)).toBe(1);
    expect(await total(staff, `?branchId=${TAGUIG}`)).toBe(1);
    const today = clinicDateOf(new Date());
    expect(await total(admin, `?from=${today}&to=${today}`)).toBe(2);
    expect(await total(admin, '?from=2020-01-01&to=2020-01-31')).toBe(0);

    await http().get(`/api/exams/${id}`).set(staff).expect(200);
    await http().get(`/api/exams/${id}`).set(doctor2).expect(200);
    await http().get(`/api/exams/${id}`).set(admin).expect(200);
    await http()
      .get(`/api/exams/${taguig.body.id as string}`)
      .set(staff)
      .expect(200);
  });

  describe('validation', () => {
    it('rejects a 0.10 sphere step, a cylinder without axis and pd 80', async () => {
      const step = await newExam({ odSphere: 0.1 }).expect(422);
      expect(step.body.error.fields.odSphere).toBe(
        'Use -30.00 to +30.00 in 0.25 steps.',
      );

      const axis = await newExam({ odSphere: -1, odCylinder: -0.75 }).expect(
        422,
      );
      expect(axis.body.error.fields).toHaveProperty('odAxis');

      const pd = await newExam({ pd: 80 }).expect(422);
      expect(pd.body.error.fields).toHaveProperty('pd');
    });

    it('checks other ranges and the merged values on edit', async () => {
      const res = await newExam({
        osCylinder: 0.5,
        osAxis: 181,
        odAdd: 0.5,
        odVa: 'x'.repeat(21),
      }).expect(422);
      expect(Object.keys(res.body.error.fields).sort()).toEqual(
        ['odAdd', 'odVa', 'osAxis', 'osCylinder'].sort(),
      );
      const axisOnly = await newExam({ osAxis: 90 }).expect(422);
      expect(axisOnly.body.error.fields).toHaveProperty('osAxis');

      const draft = await newExam({ odCylinder: -1, odAxis: 45 }).expect(201);
      const cleared = await http()
        .patch(`/api/exams/${draft.body.id as string}`)
        .set(doctor)
        .send({ odAxis: null })
        .expect(422);
      expect(cleared.body.error.fields).toHaveProperty('odAxis');
    });
  });

  describe('patient view', () => {
    it('/me/exams shows final exams only, without OCR or internal fields', async () => {
      const a = await newExam({
        odSphere: -1,
        osSphere: -1,
        diagnosis: 'Myopia',
      }).expect(201);
      await newExam({ odSphere: -3, osSphere: -3 }).expect(201); // stays a draft
      db.eyeExams.find((e) => e.id === a.body.id)!.ocrRaw = { text: 'scan' };
      db.eyeExams.find((e) => e.id === a.body.id)!.ocrImagePath =
        'exams/scan.jpg';
      await http()
        .post(`/api/exams/${a.body.id as string}/finalize`)
        .set(doctor)
        .send({})
        .expect(200);

      const res = await http().get('/api/me/exams').set(patient).expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toMatchObject({
        id: a.body.id,
        odSphere: -1,
        diagnosis: 'Myopia',
        optometrist: 'Dr. Cruz',
        branch: { code: 'PASAY', name: 'MRB Pasay' },
      });
      for (const hidden of [
        'ocrRaw',
        'ocrImagePath',
        'status',
        'source',
        'verifiedBy',
        'appointmentId',
        'patient',
      ]) {
        expect(res.body[0]).not.toHaveProperty(hidden);
      }

      // Clinic users do see the OCR data.
      const clinic = await http()
        .get(`/api/exams/${a.body.id as string}`)
        .set(staff)
        .expect(200);
      expect(clinic.body).toMatchObject({
        ocrImagePath: 'exams/scan.jpg',
        ocrRaw: { text: 'scan' },
      });
    });

    it('a patient without a file gets empty lists', async () => {
      expect(
        (await http().get('/api/me/exams').set(noFilePatient).expect(200)).body,
      ).toEqual([]);
      expect(
        (
          await http()
            .get('/api/me/prescriptions')
            .set(noFilePatient)
            .expect(200)
        ).body,
      ).toEqual([]);
      await http().get('/api/me/exams').set(staff).expect(403);
    });
  });
});
