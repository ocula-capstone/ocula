import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { hashPassword } from './../src/common/password.js';
import { OcrService } from './../src/exams/ocr.service.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { createFakeStorage, FakeStorage } from './fake-storage.js';
import { bearer, createTestApp } from './test-app.js';

const PASAY = '11111111-1111-4111-8111-111111111111';

type Auth = { Authorization: string };

/** What Gemini reads off the clinic's sample slip (Aupore LM-8 lensmeter). */
const SAMPLE = {
  text: 'DATE:2022-03-29 10:08:55\nAUPORE INSTRUMENTS CO\n<R>\nSPH: -1.75D\nCYL: -8.00D\nAXS: 72°\nPSM: 2.72Δ\n: 339°\n<L>\nSPH: +4.50D\nCYL: -7.50D\nAXS: 145°\nPSM: 0.21Δ\n: 216°\nLM-8',
  device: 'Aupore LM-8',
  od: {
    sphere: -1.75,
    cylinder: -8,
    axis: 72,
    add: null,
    prism: 2.72,
    prismBase: 339,
  },
  os: {
    sphere: 4.5,
    cylinder: -7.5,
    axis: 145,
    add: null,
    prism: 0.21,
    prismBase: 216,
  },
  pd: null,
};

const geminiAnswer = (reading: unknown, status = 200) =>
  new Response(
    status === 200
      ? JSON.stringify({
          candidates: [
            { content: { parts: [{ text: JSON.stringify(reading) }] } },
          ],
        })
      : JSON.stringify({ error: { code: status, message: 'nope' } }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );

describe('Reading exam slips (OCR) (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let storage: FakeStorage;
  let staff: Auth;
  let doctor: Auth;
  let admin: Auth;
  let examId: string;
  let photoPath: string;
  const realFetch = globalThis.fetch;
  let calls: { url: string; init: RequestInit }[];
  let answer: () => Response;

  const http = () => request(app.getHttpServer());
  const read = (as: Auth = staff, id = examId) =>
    http().post(`/api/exams/${id}/ocr`).set(as);

  beforeEach(async () => {
    calls = [];
    answer = () => geminiAnswer(SAMPLE);
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      if (String(url).startsWith('https://generativelanguage.googleapis.com')) {
        calls.push({ url: String(url), init: init ?? {} });
        return answer();
      }
      return realFetch(url, init);
    }) as typeof fetch;

    db = createFakePrisma();
    storage = createFakeStorage();
    db.addBranch({ id: PASAY, code: 'PASAY', name: 'MRB Pasay' });
    const pw = await hashPassword('password-1');
    db.addUser({ email: 'admin@mrb.test', passwordHash: pw, role: 'admin' });
    db.addUser({ email: 'staff@mrb.test', passwordHash: pw, role: 'staff' }, [
      PASAY,
    ]);
    db.addUser(
      { email: 'doc@mrb.test', passwordHash: pw, role: 'optometrist' },
      [PASAY],
    );
    app = await createTestApp(db, [], storage);
    app.get(OcrService).retryDelayMs = 0;
    admin = await bearer(app, 'admin@mrb.test', 'password-1');
    staff = await bearer(app, 'staff@mrb.test', 'password-1');
    doctor = await bearer(app, 'doc@mrb.test', 'password-1');
    const file = await http()
      .post('/api/patients')
      .set(staff)
      .send({ fullName: 'Juan Cruz' })
      .expect(201);
    // Staff already typed the right eye's sphere by hand.
    const exam = await http()
      .post('/api/exams')
      .set(doctor)
      .send({ patientId: file.body.id, branchId: PASAY, odSphere: -1 })
      .expect(201);
    examId = exam.body.id as string;
    const up = await http()
      .post(`/api/exams/${examId}/image/upload-url`)
      .set(staff)
      .send({ contentType: 'image/jpeg' })
      .expect(200);
    photoPath = up.body.path as string;
    storage.upload(photoPath);
    await http()
      .put(`/api/exams/${examId}/image`)
      .set(staff)
      .send({ path: photoPath })
      .expect(200);
  });

  afterEach(async () => {
    globalThis.fetch = realFetch;
    await app.close();
  });

  it('fills the empty readings from the photo and never overwrites typed ones', async () => {
    const res = await read().expect(200);
    expect(res.body).toMatchObject({
      source: 'ocr',
      odSphere: -1, // typed by staff: kept
      odCylinder: -8,
      odAxis: 72,
      osSphere: 4.5,
      osCylinder: -7.5,
      osAxis: 145,
      odAdd: null,
      pd: null,
    });
    expect(res.body.ocrRaw).toMatchObject({
      provider: 'gemini',
      device: 'Aupore LM-8',
      od: { sphere: -1.75, prism: 2.72, prismBase: 339 },
      kept: ['odSphere'],
    });
    expect(res.body.ocrRaw.filled).toEqual(
      expect.arrayContaining([
        'odCylinder',
        'odAxis',
        'osSphere',
        'osCylinder',
        'osAxis',
      ]),
    );
    expect(res.body.ocrRaw.text).toContain('LM-8');

    // What was sent to Gemini: the key in a header (not the URL) and the photo inline.
    expect(calls).toHaveLength(1);
    expect(calls[0].url).not.toContain('e2e-gemini-key');
    expect(
      (calls[0].init.headers as Record<string, string>)['x-goog-api-key'],
    ).toBe('e2e-gemini-key');
    const sent = JSON.parse(calls[0].init.body as string);
    expect(sent.contents[0].parts[1].inline_data).toEqual({
      mime_type: 'image/jpeg',
      data: Buffer.from(`photo:${photoPath}`).toString('base64'),
    });
    expect(sent.generationConfig).toEqual({
      temperature: 0,
      responseMimeType: 'application/json',
    });
    expect(db.auditLogs.map((a) => a.action)).toContain('exam.ocr');

    // Reading again changes nothing that is filled now.
    const again = await read(doctor).expect(200);
    expect(again.body.ocrRaw.filled).toEqual([]);
    expect(again.body.ocrRaw.kept).toEqual(
      expect.arrayContaining(['odSphere', 'odCylinder', 'odAxis']),
    );
  });

  it('when Gemini is busy: retries once, then uses the fallback model', async () => {
    // 503 "high demand" twice on the main model, then the fallback answers.
    const replies = [
      geminiAnswer(null, 503),
      geminiAnswer(null, 503),
      geminiAnswer(SAMPLE),
    ];
    answer = () => replies.shift()!;
    const res = await read().expect(200);
    expect(calls.map((c) => c.url.split('/models/')[1])).toEqual([
      'gemini-3.5-flash-lite:generateContent',
      'gemini-3.5-flash-lite:generateContent',
      'gemini-3.1-flash-lite:generateContent',
    ]);
    expect(res.body.ocrRaw.model).toBe('gemini-3.1-flash-lite');
    expect(res.body.osSphere).toBe(4.5);

    // All three busy (or out of free quota) → ocr_busy, nothing written.
    calls = [];
    answer = () => geminiAnswer(null, 429);
    expect((await read().expect(503)).body.error.code).toBe('ocr_busy');
    expect(calls).toHaveLength(3);
  });

  it('accepts an answer wrapped in a ```json fence', async () => {
    answer = () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: '```json\n' + JSON.stringify(SAMPLE) + '\n```' },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    const res = await read().expect(200);
    expect(res.body.osAxis).toBe(145);
  });

  it('explains what went wrong', async () => {
    answer = () => geminiAnswer(null, 500);
    expect((await read().expect(502)).body.error.code).toBe('ocr_error');
    answer = () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'not json' }] } }],
        }),
        { status: 200 },
      );
    expect((await read().expect(502)).body.error.code).toBe('ocr_error');
    answer = () =>
      geminiAnswer({ text: '', device: null, od: null, os: null, pd: null });
    expect((await read().expect(422)).body.error.code).toBe('ocr_failed');
    // Nothing was written by the failed tries.
    expect(db.eyeExams[0].source).toBe('manual');
  });

  it('needs a photo, a draft, and staff or a doctor of the branch', async () => {
    await http().delete(`/api/exams/${examId}/image`).set(staff).expect(204);
    const none = await read().expect(422);
    expect(none.body.error.code).toBe('no_image');
    expect(calls).toHaveLength(0);
    await read(admin).expect(403);
    db.eyeExams[0].status = 'final';
    expect((await read().expect(409)).body.error.code).toBe('exam_final');
  });
});
