import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';
import {
  type ApiExam,
  type ApiPrescription,
  type Readings,
  addOutsidePrescription,
  saveFinalPrescription,
  startExam,
  toHistoryPrescription,
  toScan,
} from '@/api/exams';

// The request is caught here, so the test sees exactly what would be sent.
// A test may set `reply` to answer (or refuse) a request itself.
const sent = vi.hoisted(() => ({
  calls: [] as { path: string; body: unknown }[],
  reply: null as null | ((path: string) => unknown),
}));
vi.mock('@/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/client')>()),
  api: async (path: string, init?: { body?: unknown }) => {
    sent.calls.push({ path, body: init?.body });
    return sent.reply ? sent.reply(path) : {};
  },
}));

const numbers = {
  odSphere: 1.25,
  odCylinder: -0.5,
  odAxis: 90,
  odAdd: 2,
  osSphere: 0,
  osCylinder: null,
  osAxis: null,
  osAdd: null,
  pd: 62.5,
};

const exam: ApiExam = {
  ...numbers,
  id: 'e1',
  status: 'draft',
  examinedAt: '2026-11-26T01:30:00Z', // 9:30 AM in Manila
  appointmentId: null,
  patient: { id: 'p1', code: 'P-000001', fullName: 'Ana Reyes' },
  branch: { id: 'b1', code: 'PASAY', name: 'MRB Optical Clinic Pasay' },
  optometrist: { id: 'd1', fullName: 'Dr. Jun Bueza' },
  ocrImagePath: null,
  chiefComplaint: null,
  odVa: null,
  osVa: null,
  diagnosis: null,
  recommendations: null,
};

describe('reading numbers from the server', () => {
  it('signs powers, keeps two decimals, shows 0.00, and leaves unmeasured boxes empty', () => {
    const scan = toScan(exam);
    expect(scan.od).toEqual(['+1.25', '-0.50', '90']);
    expect(scan.os).toEqual(['0.00', '', '']);
    expect(scan.add).toEqual(['+2.00', '']);
    expect(scan.pd).toBe('62.5');
  });

  it('reads a prescription the same way, outside when it has no exam', () => {
    const rx: ApiPrescription = {
      ...numbers,
      id: 'rx1',
      type: 'contact_lens',
      examId: null,
      prescribedBy: null,
      notes: 'Daily wear only.',
      issuedAt: '2026-11-25T17:00:00Z', // Nov 26 in Manila
      expiresAt: '2027-11-26',
      isExpired: false,
    };
    expect(toHistoryPrescription(rx)).toMatchObject({
      day: '2026-11-26',
      outside: true,
      contactLens: true,
      doctor: null,
      od: ['+1.25', '-0.50', '90'],
      add: ['+2.00', ''],
      notes: 'Daily wear only.',
    });
  });
});

describe('sending numbers to the server', () => {
  it('drops the + sign and sends an empty box as null (not measured)', async () => {
    await saveFinalPrescription(
      'e1',
      { od: ['+1.25', '-0.50', '90'], os: ['0.00', ' ', ''], add: ['+2.00', ''], pd: '62.5' },
      'd1',
    );
    expect(sent.calls.at(-1)).toEqual({
      path: '/prescriptions',
      body: { examId: 'e1', prescribedById: 'd1', ...numbers },
    });
  });

  it('sends a box that is not a number as typed, for the server to refuse', async () => {
    await saveFinalPrescription(
      'e1',
      { od: ['1.25x', '', '90°'], os: ['', '', ''], add: ['', ''], pd: '62mm' },
      'd1',
    );
    expect(sent.calls.at(-1)?.body).toMatchObject({ odSphere: '1.25x', odAxis: '90°', pd: '62mm' });
  });

  it('sends an outside prescription for the patient, its kind, and the expiry only when given', async () => {
    const readings: Readings = {
      od: ['+1.25', '-0.50', '90'],
      os: ['0.00', '', ''],
      add: ['+2.00', ''],
      pd: '62.5',
    };
    await addOutsidePrescription({
      patientId: 'p1',
      type: 'contact_lens',
      expiresOn: '',
      readings,
    });
    expect(sent.calls.at(-1)).toEqual({
      path: '/prescriptions',
      body: { patientId: 'p1', type: 'contact_lens', ...numbers },
    });
    await addOutsidePrescription({
      patientId: 'p1',
      type: 'spectacles',
      expiresOn: '2027-12-01',
      readings,
    });
    expect(sent.calls.at(-1)?.body).toMatchObject({ type: 'spectacles', expiresAt: '2027-12-01' });
  });
});

describe('startExam', () => {
  afterEach(() => {
    sent.reply = null;
  });
  const input = { patientId: 'p1', branchId: 'b1', appointmentId: 'v7', optometristId: 'd1' };

  it("reopens the visit's draft when the visit already has an exam", async () => {
    sent.reply = (path) => {
      if (path === '/exams') throw new ApiError(409, 'appointment_has_exam', 'Has an exam.');
      return { items: [exam, { ...exam, id: 'e7', appointmentId: 'v7' }] };
    };
    const scan = await startExam(input);
    expect(scan.id).toBe('e7');
    expect(sent.calls.at(-1)?.path).toBe('/exams?patientId=p1&status=draft&pageSize=100');
  });

  it('passes any other refusal on', async () => {
    sent.reply = () => {
      throw new ApiError(409, 'invalid_status', 'Not checked in.');
    };
    await expect(startExam(input)).rejects.toMatchObject({ code: 'invalid_status' });
  });
});
