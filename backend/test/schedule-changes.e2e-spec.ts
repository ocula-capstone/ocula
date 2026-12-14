import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import {
  addDays,
  clinicDateOf,
  clinicInstant,
  dayOfWeek,
} from './../src/common/clinic-time.js';
import { hashPassword } from './../src/common/password.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';
const TAGUIG = '22222222-2222-4222-8222-222222222222';

/** A Monday about five weeks from now, so the tests never depend on today's date. */
function futureMonday(): string {
  let d = addDays(clinicDateOf(new Date()), 35);
  while (dayOfWeek(d) !== 1) d = addDays(d, 1);
  return d;
}

type Auth = { Authorization: string };
type Slot = {
  optometrist: { id: string; fullName: string };
  startsAt: string;
  available: boolean;
};

describe('Two branches: overlapping hours, travel time, one-date doctor changes (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let admin: Auth;
  let staff: Auth; // both branches
  let pasayStaff: Auth;
  let doctor: Auth;
  let patient: Auth;
  let junId: string;
  let daisieId: string;
  let patientId: string;
  let walkInId: string;
  const monday = futureMonday();
  const at = (clock: string, date = monday) =>
    clinicInstant(
      date,
      Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3)),
    ).toISOString();

  const http = () => request(app.getHttpServer());
  const addSchedule = (body: Record<string, unknown>) =>
    http()
      .post('/api/schedules')
      .set(admin)
      .send({ dayOfWeek: 1, slotMinutes: 30, ...body })
      .expect(201);
  const book = (
    branchId: string,
    clock: string,
    optometristId: string,
    pid = walkInId,
  ) =>
    http()
      .post('/api/appointments')
      .set(staff)
      .send({ patientId: pid, branchId, startsAt: at(clock), optometristId });
  /** "HH:mm" → free?, for one doctor at one branch. */
  const slotsOf = async (branchId: string, who: string, date = monday) => {
    const res = await http()
      .get(`/api/appointments/slots?branchId=${branchId}&date=${date}`)
      .set(staff)
      .expect(200);
    const out: Record<string, boolean> = {};
    for (const s of res.body.slots as Slot[]) {
      if (s.optometrist.id !== who) continue;
      const clock = new Date(s.startsAt).toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Manila',
        hour: '2-digit',
        minute: '2-digit',
      });
      out[clock] = s.available;
    }
    return out;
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
      [PASAY, TAGUIG],
    );
    db.addUser(
      {
        email: 'pstaff@mrb.test',
        passwordHash: pw,
        role: 'staff',
        fullName: 'Pia',
      },
      [PASAY],
    );
    junId = db.addUser(
      {
        email: 'jun@mrb.test',
        passwordHash: pw,
        role: 'optometrist',
        fullName: 'Dr. Jun',
      },
      [PASAY, TAGUIG],
    ).id;
    daisieId = db.addUser(
      {
        email: 'daisie@mrb.test',
        passwordHash: pw,
        role: 'optometrist',
        fullName: 'Dr. Daisie',
      },
      [PASAY, TAGUIG],
    ).id;
    app = await createTestApp(db);
    admin = await bearer(app, 'admin@mrb.test', 'password-1');
    staff = await bearer(app, 'staff@mrb.test', 'password-1');
    pasayStaff = await bearer(app, 'pstaff@mrb.test', 'password-1');
    doctor = await bearer(app, 'jun@mrb.test', 'password-1');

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
    walkInId = (
      await http()
        .post('/api/patients')
        .set(staff)
        .send({ fullName: 'Juan Cruz' })
        .expect(201)
    ).body.id;

    // The clinic's real week (Mondays): Dr. Jun at Taguig 9–5, plus an on-request
    // Pasay morning 9–10 that overlaps it; Dr. Daisie at Pasay in the evening.
    await addSchedule({
      optometristId: junId,
      branchId: TAGUIG,
      startTime: '09:00',
      endTime: '17:00',
    });
    await addSchedule({
      optometristId: junId,
      branchId: PASAY,
      startTime: '09:00',
      endTime: '10:00',
    });
    await addSchedule({
      optometristId: daisieId,
      branchId: PASAY,
      startTime: '17:00',
      endTime: '18:30',
    });
  });

  afterEach(async () => {
    await app.close();
  });

  describe('travel time', () => {
    it('a Pasay morning visit opens his Taguig day only after travel', async () => {
      // A patient books the Pasay morning online.
      await http()
        .post('/api/appointments')
        .set(patient)
        .send({ branchId: PASAY, startsAt: at('09:00'), optometristId: junId })
        .expect(201);

      const taguig = await slotsOf(TAGUIG, junId);
      expect(taguig['09:00']).toBe(false);
      expect(taguig['09:30']).toBe(false);
      expect(taguig['10:00']).toBe(true);
      // The rest of his Pasay morning is still bookable.
      expect((await slotsOf(PASAY, junId))['09:30']).toBe(true);

      // Staff can't squeeze in a Taguig visit before he arrives.
      const res = await book(TAGUIG, '09:30', junId).expect(409);
      expect(res.body.error.code).toBe('slot_taken');
      await book(TAGUIG, '10:00', junId).expect(201);
    });

    it('a Taguig booking blocks his Pasay morning around it', async () => {
      await book(TAGUIG, '10:00', junId).expect(201);
      const pasay = await slotsOf(PASAY, junId);
      expect(pasay['09:00']).toBe(true); // ends 9:30, travel to Taguig by 10:00
      expect(pasay['09:30']).toBe(false);
      const online = await http()
        .post('/api/appointments')
        .set(patient)
        .send({ branchId: PASAY, startsAt: at('09:30'), optometristId: junId })
        .expect(409);
      expect(online.body.error.code).toBe('slot_taken');
    });

    it('the admin sets the travel time (0 = none)', async () => {
      await book(PASAY, '09:00', junId).expect(201);
      expect((await slotsOf(TAGUIG, junId))['09:30']).toBe(false);
      const saved = await http()
        .patch('/api/settings')
        .set(admin)
        .send({ travelMinutes: 0 })
        .expect(200);
      expect(saved.body.travelMinutes).toBe(0);
      const taguig = await slotsOf(TAGUIG, junId);
      expect(taguig['09:00']).toBe(false); // he's in Pasay
      expect(taguig['09:30']).toBe(true);
      await http()
        .patch('/api/settings')
        .set(admin)
        .send({ travelMinutes: 181 })
        .expect(422);
    });
  });

  describe('one-date doctor changes', () => {
    const cover = (body: Record<string, unknown> = {}, as: Auth = staff) =>
      http()
        .post('/api/schedule-changes')
        .set(as)
        .send({
          date: monday,
          branchId: TAGUIG,
          optometristId: daisieId,
          replacesId: junId,
          reason: 'Seminar',
          ...body,
        });

    it('Dr. Daisie covers Dr. Jun at Taguig: slots and booked visits move, then undo', async () => {
      const visit = await book(TAGUIG, '11:00', junId, patientId).expect(201);

      const res = await cover().expect(201);
      expect(res.body).toMatchObject({
        date: monday,
        branch: { code: 'TAGUIG' },
        optometrist: { fullName: 'Dr. Daisie' },
        replaces: { fullName: 'Dr. Jun' },
        reason: 'Seminar',
        movedAppointments: 1,
      });

      // Her slots now, not his; the moved visit keeps its time.
      expect(Object.keys(await slotsOf(TAGUIG, junId))).toHaveLength(0);
      const hers = await slotsOf(TAGUIG, daisieId);
      expect(hers['09:00']).toBe(true);
      expect(hers['11:00']).toBe(false);
      const moved = await http()
        .get(`/api/appointments/${visit.body.id}`)
        .set(staff)
        .expect(200);
      expect(moved.body.optometrist.fullName).toBe('Dr. Daisie');
      expect(moved.body.startsAt).toBe(visit.body.startsAt);
      const note = db.notifications.find((n) => n.title === 'Doctor changed');
      expect(note?.body).toContain('with Dr. Daisie instead of Dr. Jun');

      // Only that date: the next Monday is his again.
      const next = addDays(monday, 7);
      expect((await slotsOf(TAGUIG, junId, next))['09:00']).toBe(true);

      // Everyone at the branch can see it, even the doctor.
      const list = await http()
        .get(`/api/schedule-changes?date=${monday}`)
        .set(doctor)
        .expect(200);
      expect(list.body).toHaveLength(1);

      // Undo: his hours and the visit come back.
      await http()
        .delete(`/api/schedule-changes/${res.body.id}`)
        .set(staff)
        .expect(204);
      expect((await slotsOf(TAGUIG, junId))['11:00']).toBe(false);
      const back = await http()
        .get(`/api/appointments/${visit.body.id}`)
        .set(staff)
        .expect(200);
      expect(back.body.optometrist.fullName).toBe('Dr. Jun');
      expect(
        (await http().get('/api/schedule-changes').set(staff).expect(200)).body,
      ).toHaveLength(0);
    });

    it('nothing moves when the covering doctor is busy', async () => {
      await book(TAGUIG, '11:00', junId).expect(201);
      // Dr. Daisie already has a Pasay visit at 11:00 (no time to travel).
      await book(PASAY, '11:00', daisieId, patientId).expect(201);
      const res = await cover().expect(409);
      expect(res.body.error.code).toBe('covering_doctor_busy');
      expect(res.body.error.message).toContain('11:00');
      expect(db.scheduleChanges).toHaveLength(0);
    });

    it('validates the change', async () => {
      const same = await cover({ optometristId: junId }).expect(422);
      expect(same.body.error.fields).toHaveProperty('optometristId');
      const past = await cover({ date: '2020-01-06' }).expect(422);
      expect(past.body.error.fields).toHaveProperty('date');
      // Dr. Daisie has no Taguig hours on Mondays, so there's nothing to cover.
      const noHours = await cover({
        optometristId: junId,
        replacesId: daisieId,
      }).expect(422);
      expect(noHours.body.error.fields.replacesId).toContain('no hours');
      await cover().expect(201);
      const twice = await cover().expect(409);
      expect(twice.body.error.code).toBe('schedule_change_exists');
    });

    it('staff of the branch and the admin only', async () => {
      await cover({}, doctor).expect(403);
      const other = await cover({}, pasayStaff).expect(403);
      expect(other.body.error.code).toBe('branch_forbidden');
      await cover({}, admin).expect(201);
    });
  });

  it('overlapping hours are allowed only across branches', async () => {
    const res = await http()
      .post('/api/schedules')
      .set(admin)
      .send({
        optometristId: junId,
        branchId: TAGUIG,
        dayOfWeek: 1,
        startTime: '16:00',
        endTime: '18:00',
      })
      .expect(409);
    expect(res.body.error.code).toBe('schedule_overlap');
  });
});
