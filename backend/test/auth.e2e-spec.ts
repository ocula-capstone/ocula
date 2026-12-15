import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { hashToken } from './../src/auth/token.service.js';
import { hashPassword } from './../src/common/password.js';
import { MailService } from './../src/mail/mail.service.js';
import type { MailMessage } from './../src/mail/mail.service.js';
import { createFakePrisma, FakePrisma } from './fake-prisma.js';
import { createTestApp, lastLoginCode, signIn } from './test-app.js';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let db: FakePrisma;
  let sent: MailMessage[];

  /** Both steps for clinic accounts (the code comes from the sent mail). */
  const login = (identifier: string, password: string) =>
    signIn(app, { identifier, password });

  beforeEach(async () => {
    db = createFakePrisma();
    sent = [];
    db.addUser({
      id: '00000000-0000-4000-8000-000000000001',
      email: 'staff@mrb.test',
      phone: '+639171234567',
      passwordHash: await hashPassword('staff-password'),
      fullName: 'Maria Santos',
      role: 'staff',
      mustChangePassword: true,
      isActive: true,
    });

    app = await createTestApp(db, sent);
  });

  afterEach(async () => {
    await app.close();
  });

  it('logs in with the right password (email is case-insensitive)', async () => {
    const res = await login('  STAFF@mrb.test ', 'staff-password').expect(200);
    expect(res.body).toMatchObject({
      expiresIn: 900,
      user: {
        email: 'staff@mrb.test',
        role: 'staff',
        mustChangePassword: true,
      },
    });
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('rejects a wrong password and an unknown email the same way', async () => {
    const wrong = await login('staff@mrb.test', 'nope').expect(401);
    const unknown = await login('ghost@mrb.test', 'nope').expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.error.code).toBe('invalid_credentials');
  });

  it('tells a disabled account only after the right password', async () => {
    db.users[0].isActive = false;
    const right = await login('staff@mrb.test', 'staff-password').expect(403);
    expect(right.body.error.code).toBe('account_disabled');
    const wrong = await login('staff@mrb.test', 'nope').expect(401);
    expect(wrong.body.error.code).toBe('invalid_credentials');
  });

  it('validates the login body', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({})
      .expect(422);
    expect(Object.keys(res.body.error.fields).sort()).toEqual([
      'identifier',
      'password',
    ]);
  });

  it('GET /me needs a valid access token', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not-a-token')
      .expect(401);

    const { body } = await login('staff@mrb.test', 'staff-password');
    const me = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);
    expect(me.body).toEqual(body.user);
  });

  describe('refresh token reuse', () => {
    const refresh = (refreshToken: string) =>
      request(app.getHttpServer())
        .post('/api/auth/refresh')
        .send({ refreshToken });
    /** The session id inside an access token. */
    const sid = (accessToken: string) =>
      (
        JSON.parse(
          Buffer.from(accessToken.split('.')[1], 'base64url').toString(),
        ) as { sid: string }
      ).sid;
    const row = (token: string) =>
      db.refreshTokens.find((t) => t.tokenHash === hashToken(token))!;

    it('within 30 s: a just-rotated token gets a new pair in the same session, nothing revoked', async () => {
      const { body: first } = await login('staff@mrb.test', 'staff-password');
      const second = (await refresh(first.refreshToken).expect(200)).body;
      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(row(first.refreshToken).replacedBy).toBe(
        row(second.refreshToken).id,
      );

      // The first response got lost (or another tab refreshed): use the old token again.
      const retry = (await refresh(first.refreshToken).expect(200)).body;
      expect(retry.refreshToken).not.toBe(first.refreshToken);
      expect(retry.refreshToken).not.toBe(second.refreshToken);
      expect(sid(retry.accessToken)).toBe(sid(first.accessToken));
      expect(sid(second.accessToken)).toBe(sid(first.accessToken));
      // No reuse alarm: both newer tokens still work.
      expect(
        db.refreshTokens.filter((t) => t.revokedAt && !t.replacedBy),
      ).toHaveLength(0);
      await refresh(second.refreshToken).expect(200);
      const last = (await refresh(retry.refreshToken).expect(200)).body;
      await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${last.accessToken}`)
        .expect(200);
    });

    it('two tabs refreshing with the same token at once both stay logged in', async () => {
      const { body: first } = await login('staff@mrb.test', 'staff-password');
      const [a, b] = await Promise.all([
        refresh(first.refreshToken),
        refresh(first.refreshToken),
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(a.body.refreshToken).not.toBe(b.body.refreshToken);
      expect(sid(a.body.accessToken)).toBe(sid(first.accessToken));
      expect(sid(b.body.accessToken)).toBe(sid(first.accessToken));
      await refresh(a.body.refreshToken).expect(200);
      await refresh(b.body.refreshToken).expect(200);
    });

    it('after 30 s: reuse is treated as theft and ends the session', async () => {
      const { body: first } = await login('staff@mrb.test', 'staff-password');
      const second = (await refresh(first.refreshToken).expect(200)).body;
      row(first.refreshToken).revokedAt = new Date(Date.now() - 30_001);

      const reused = await refresh(first.refreshToken).expect(401);
      expect(reused.body.error.code).toBe('invalid_refresh_token');
      // The newer token is revoked too.
      const after = await refresh(second.refreshToken).expect(401);
      expect(after.body.error.code).toBe('invalid_refresh_token');
    });

    it('never brings back a session that was logged out, even within 30 s', async () => {
      const { body: first } = await login('staff@mrb.test', 'staff-password');
      const second = (await refresh(first.refreshToken).expect(200)).body;
      await request(app.getHttpServer())
        .post('/api/auth/logout')
        .send({ refreshToken: second.refreshToken })
        .expect(204);
      await refresh(first.refreshToken).expect(401);
      await refresh(second.refreshToken).expect(401);
      expect(db.refreshTokens.filter((t) => !t.revokedAt)).toHaveLength(0);
    });
  });

  it('logout ends the session', async () => {
    const { body } = await login('staff@mrb.test', 'staff-password');
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .send({ refreshToken: body.refreshToken })
      .expect(204);
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: body.refreshToken })
      .expect(401);
  });

  it('registers a patient and refuses a taken email', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        privacyConsent: true,
        phone: '09170000001',
        birthDate: '1990-01-01',
        email: 'Juan@Example.com',
        password: 'patient-pass',
        fullName: ' Juan Dela Cruz ',
      })
      .expect(201);
    expect(res.body.user).toMatchObject({
      email: 'juan@example.com',
      fullName: 'Juan Dela Cruz',
      role: 'patient',
      mustChangePassword: false,
    });
    expect(db.patients).toHaveLength(1);

    const again = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        privacyConsent: true,
        phone: '09170000002',
        birthDate: '1990-01-01',
        email: 'juan@example.com',
        password: 'patient-pass',
        fullName: 'Juan',
      })
      .expect(409);
    expect(again.body.error.code).toBe('email_taken');
  });

  it('limits sign-ups to 10 per hour per network address', async () => {
    const signUp = (n: number, ip?: string) => {
      const req = request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          privacyConsent: true,
          fullName: `Patient ${n}`,
          phone: `0917555${String(n).padStart(4, '0')}`,
          password: 'patient-pass-1',
          birthDate: '1990-01-01',
        });
      return ip ? req.set('X-Real-IP', ip) : req;
    };
    for (let n = 1; n <= 10; n++) await signUp(n).expect(201);
    const blocked = await signUp(11).expect(429);
    expect(blocked.body.error.code).toBe('too_many_attempts');
    expect(blocked.headers['retry-after']).toBeDefined();
    // Another network (Vercel's x-real-ip) has its own count.
    await signUp(12, '203.0.113.7').expect(201);
  });

  it('register ignores a role sent by the client', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({
        privacyConsent: true,
        phone: '09170000003',
        birthDate: '1990-01-01',
        email: 'sneaky@example.com',
        password: 'patient-pass',
        fullName: 'X',
        role: 'admin',
      })
      .expect(201);
    expect(res.body.user.role).toBe('patient');
  });

  it('changes the password and clears mustChangePassword', async () => {
    const { body } = await login('staff@mrb.test', 'staff-password');
    const auth = { Authorization: `Bearer ${body.accessToken}` };

    const wrong = await request(app.getHttpServer())
      .post('/api/auth/change-password')
      .set(auth)
      .send({ currentPassword: 'nope', newPassword: 'new-password-1' })
      .expect(403);
    expect(wrong.body.error.code).toBe('wrong_current_password');

    await request(app.getHttpServer())
      .post('/api/auth/change-password')
      .set(auth)
      .send({
        currentPassword: 'staff-password',
        newPassword: 'new-password-1',
      })
      .expect(204);

    await login('staff@mrb.test', 'staff-password').expect(401);
    const relogin = await login('staff@mrb.test', 'new-password-1').expect(200);
    expect(relogin.body.user.mustChangePassword).toBe(false);
  });

  it('keeps the health check public', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200);
  });

  it('changing the password logs out other sessions but keeps this one', async () => {
    const { body: phone } = await login('staff@mrb.test', 'staff-password');
    const { body: laptop } = await login('staff@mrb.test', 'staff-password');

    await request(app.getHttpServer())
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${laptop.accessToken}`)
      .send({
        currentPassword: 'staff-password',
        newPassword: 'new-password-1',
      })
      .expect(204);

    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: phone.refreshToken })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken: laptop.refreshToken })
      .expect(200);
  });

  describe('forgot and reset password', () => {
    const tokenFrom = (message: MailMessage) =>
      decodeURIComponent(/token=(\S+)/.exec(message.text)?.[1] ?? '');

    it('answers 202 the same way for unknown emails and sends nothing', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/forgot-password')
        .send({ email: 'ghost@mrb.test' })
        .expect(202);
      expect(res.body.message).toEqual(expect.any(String));
      expect(sent).toHaveLength(0);
    });

    it('emails a one-time link that resets the password and logs out everywhere', async () => {
      const { body: session } = await login('staff@mrb.test', 'staff-password');
      sent.length = 0; // drop the sign-in code email

      await request(app.getHttpServer())
        .post('/api/auth/forgot-password')
        .send({ email: 'STAFF@mrb.test' })
        .expect(202);
      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe('staff@mrb.test');
      expect(sent[0].text).toContain(
        'http://localhost:5173/reset-password?token=',
      );
      const token = tokenFrom(sent[0]);

      await request(app.getHttpServer())
        .post('/api/auth/reset-password')
        .send({ token, newPassword: 'brand-new-pass' })
        .expect(204);

      // The link works only once.
      const again = await request(app.getHttpServer())
        .post('/api/auth/reset-password')
        .send({ token, newPassword: 'another-pass-1' })
        .expect(400);
      expect(again.body.error.code).toBe('invalid_or_expired_token');

      await login('staff@mrb.test', 'staff-password').expect(401);
      const relogin = await login('staff@mrb.test', 'brand-new-pass').expect(
        200,
      );
      expect(relogin.body.user.mustChangePassword).toBe(false);
      await request(app.getHttpServer())
        .post('/api/auth/refresh')
        .send({ refreshToken: session.refreshToken })
        .expect(401);
    });

    it('only the newest link works, and expired links are refused', async () => {
      const forgot = () =>
        request(app.getHttpServer())
          .post('/api/auth/forgot-password')
          .send({ email: 'staff@mrb.test' })
          .expect(202);
      await forgot();
      await forgot();
      const [older, newer] = sent.map(tokenFrom);

      await request(app.getHttpServer())
        .post('/api/auth/reset-password')
        .send({ token: older, newPassword: 'brand-new-pass' })
        .expect(400);

      db.passwordResetTokens[db.passwordResetTokens.length - 1].expiresAt =
        new Date(Date.now() - 1000);
      await request(app.getHttpServer())
        .post('/api/auth/reset-password')
        .send({ token: newer, newPassword: 'brand-new-pass' })
        .expect(400);
    });
  });

  describe('accounts v2', () => {
    it.each(['09171234567', '9171234567', '+639171234567', '0917 123 4567'])(
      'logs in by phone written as %s',
      async (phone) => {
        const res = await login(phone, 'staff-password').expect(200);
        expect(res.body.user).toMatchObject({
          email: 'staff@mrb.test',
          phone: '+639171234567',
        });
      },
    );

    it('still accepts the old { email } login body', async () => {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'staff@mrb.test', password: 'staff-password' })
        .expect(200);
    });

    it('rejects an identifier that is neither an email nor a phone', async () => {
      const res = await login('12345', 'staff-password').expect(422);
      expect(res.body.error.fields.identifier).toBeDefined();
    });

    it('registers with a phone and no email, and saves the patient file', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          privacyConsent: true,
          fullName: 'Lola Rosa',
          phone: '0918 765 4321',
          password: 'patient-pass',
          birthDate: '1950-03-15',
          sex: 'female',
        })
        .expect(201);
      expect(res.body.user).toMatchObject({
        email: null,
        phone: '+639187654321',
        role: 'patient',
        mustChangePassword: false,
        branches: [],
      });
      expect(db.patients[0]).toMatchObject({
        fullName: 'Lola Rosa',
        phone: '+639187654321',
        sex: 'female',
        userId: res.body.user.id,
      });
      expect(
        (db.patients[0].birthDate as Date).toISOString().slice(0, 10),
      ).toBe('1950-03-15');

      await login('09187654321', 'patient-pass').expect(200);
    });

    it('refuses a phone already used by any account', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          privacyConsent: true,
          fullName: 'Copy',
          phone: '09171234567',
          password: 'patient-pass',
          birthDate: '1990-01-01',
        })
        .expect(409);
      expect(res.body.error).toMatchObject({
        code: 'phone_taken',
        fields: { phone: expect.any(String) },
      });
    });

    it('validates phone, birth date and sex', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          privacyConsent: true,
          fullName: 'X',
          phone: '12345',
          password: 'patient-pass',
          birthDate: 'soon',
          sex: 'x',
        })
        .expect(422);
      expect(Object.keys(res.body.error.fields).sort()).toEqual([
        'birthDate',
        'phone',
        'sex',
      ]);

      const future = await request(app.getHttpServer())
        .post('/api/auth/register')
        .send({
          privacyConsent: true,
          fullName: 'X',
          phone: '09170000099',
          password: 'patient-pass',
          birthDate: '2999-01-01',
        })
        .expect(422);
      expect(future.body.error.fields.birthDate).toBeDefined();
    });

    it('/me returns phone and branches', async () => {
      const { body } = await login('staff@mrb.test', 'staff-password');
      const me = await request(app.getHttpServer())
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${body.accessToken}`)
        .expect(200);
      expect(me.body).toMatchObject({ phone: '+639171234567', branches: [] });
    });
  });

  describe('clinic sign-in: portals and the emailed code', () => {
    const PATIENT = '00000000-0000-4000-8000-0000000000a1';
    const ADMIN = '00000000-0000-4000-8000-0000000000a2';
    const http = () => request(app.getHttpServer());
    const raw = (body: object) => http().post('/api/auth/login').send(body);
    const verify = (body: object) =>
      http().post('/api/auth/login/verify').send(body);
    const resend = (challengeId: string) =>
      http().post('/api/auth/login/resend').send({ challengeId });
    const challenge = (id: string) =>
      db.loginChallenges.find((c) => c.id === id)!;

    beforeEach(async () => {
      db.addUser({
        id: PATIENT,
        email: 'juan@gmail.com',
        phone: '+639180000001',
        passwordHash: await hashPassword('patient-pass'),
        role: 'patient',
      });
      db.addUser({
        id: ADMIN,
        email: 'admin@mrb.test',
        phone: '+639180000002',
        passwordHash: await hashPassword('admin-password'),
        role: 'admin',
      });
    });

    it('clinic accounts get { step: code } and an email, then tokens from /verify', async () => {
      const res = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
        portal: 'clinic',
      }).expect(200);
      expect(res.body).toEqual({
        step: 'code',
        challengeId: expect.any(String),
        expiresIn: 300,
        sentTo: 's•••@mrb.test',
      });
      expect(res.body.accessToken).toBeUndefined();
      expect(sent).toHaveLength(1);
      expect(sent[0].to).toBe('staff@mrb.test');
      const code = lastLoginCode(sent);
      expect(sent[0].text).toContain(code);
      // Only a hash is stored.
      expect(JSON.stringify(db.loginChallenges)).not.toContain(`"${code}"`);
      expect(db.users[0].lastLoginAt).toBeNull();

      const ok = await verify({
        challengeId: res.body.challengeId,
        code: ` ${code.slice(0, 3)} ${code.slice(3)} `,
      }).expect(200);
      expect(ok.body).toMatchObject({
        accessToken: expect.any(String),
        refreshToken: expect.any(String),
        user: { email: 'staff@mrb.test', role: 'staff' },
      });
      expect(ok.body.deviceToken).toBeUndefined();
      expect(db.users[0].lastLoginAt).not.toBeNull();
      expect(db.auditLogs.at(-1)).toMatchObject({
        action: 'auth.login',
        data: { via: 'code' },
      });

      // A code works once.
      const again = await verify({
        challengeId: res.body.challengeId,
        code,
      }).expect(400);
      expect(again.body.error.code).toBe('code_expired');
    });

    it('patients sign in as before, with or without portal', async () => {
      for (const portal of [undefined, 'patient']) {
        const res = await raw({
          identifier: '09180000001',
          password: 'patient-pass',
          portal,
        }).expect(200);
        expect(res.body.accessToken).toEqual(expect.any(String));
      }
      expect(sent).toHaveLength(0);
    });

    it('wrong_portal only after the right password, and it counts toward the lockout', async () => {
      const staffOnPatient = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
        portal: 'patient',
      }).expect(403);
      expect(staffOnPatient.body.error.code).toBe('wrong_portal');
      const patientOnClinic = await raw({
        identifier: 'juan@gmail.com',
        password: 'patient-pass',
        portal: 'clinic',
      }).expect(403);
      expect(patientOnClinic.body.error.code).toBe('wrong_portal');
      expect(sent).toHaveLength(0);

      // A wrong password never tells which kind of account it is.
      const guess = await raw({
        identifier: 'staff@mrb.test',
        password: 'nope',
        portal: 'patient',
      }).expect(401);
      expect(guess.body.error.code).toBe('invalid_credentials');

      for (let i = 0; i < 3; i++) {
        await raw({
          identifier: 'staff@mrb.test',
          password: 'staff-password',
          portal: 'patient',
        }).expect(403);
      }
      const locked = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
        portal: 'clinic',
      }).expect(429);
      expect(locked.body.error.code).toBe('too_many_attempts');
    });

    it('validates portal and the code', async () => {
      const portal = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
        portal: 'staff',
      }).expect(422);
      expect(portal.body.error.fields.portal).toBeDefined();
      const bad = await verify({ challengeId: 'x', code: '12ab' }).expect(422);
      expect(Object.keys(bad.body.error.fields).sort()).toEqual([
        'challengeId',
        'code',
      ]);
    });

    it('wrong codes: code_invalid with tries left, then too_many_attempts closes the challenge', async () => {
      const { body } = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
      }).expect(200);
      const code = lastLoginCode(sent);
      const wrong = code === '000000' ? '111111' : '000000';

      const first = await verify({
        challengeId: body.challengeId,
        code: wrong,
      }).expect(400);
      expect(first.body.error).toMatchObject({
        code: 'code_invalid',
        message: 'That code is not right. 4 tries left.',
        fields: { code: expect.any(String) },
      });
      for (let i = 0; i < 3; i++)
        await verify({ challengeId: body.challengeId, code: wrong }).expect(
          400,
        );
      const fifth = await verify({
        challengeId: body.challengeId,
        code: wrong,
      }).expect(429);
      expect(fifth.body.error.code).toBe('too_many_attempts');

      const late = await verify({ challengeId: body.challengeId, code }).expect(
        400,
      );
      expect(late.body.error.code).toBe('code_expired');
    });

    it('locks the account after 10 wrong codes across sign-ins', async () => {
      for (let round = 0; round < 2; round++) {
        const { body } = await raw({
          identifier: 'staff@mrb.test',
          password: 'staff-password',
        }).expect(200);
        const wrong = lastLoginCode(sent) === '000000' ? '111111' : '000000';
        for (let i = 0; i < 5; i++)
          await verify({ challengeId: body.challengeId, code: wrong });
      }
      const locked = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
      }).expect(429);
      expect(locked.body.error.code).toBe('too_many_attempts');
      expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('code_expired after 5 minutes, and a new sign-in replaces the old challenge', async () => {
      const { body: first } = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
      }).expect(200);
      const firstCode = lastLoginCode(sent);
      challenge(first.challengeId).expiresAt = new Date(Date.now() - 1000);
      const expired = await verify({
        challengeId: first.challengeId,
        code: firstCode,
      }).expect(400);
      expect(expired.body.error.code).toBe('code_expired');

      const { body: second } = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
      }).expect(200);
      expect(db.loginChallenges).toHaveLength(1);
      const gone = await verify({
        challengeId: first.challengeId,
        code: firstCode,
      }).expect(400);
      expect(gone.body.error.code).toBe('code_expired');
      await verify({
        challengeId: second.challengeId,
        code: lastLoginCode(sent),
      }).expect(200);
    });

    it('resend: 30 s apart, a new code replaces the old, at most 3 resends', async () => {
      const { body } = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
      }).expect(200);
      const oldCode = lastLoginCode(sent);

      const tooSoon = await resend(body.challengeId).expect(429);
      expect(tooSoon.body.error.code).toBe('too_many_attempts');
      expect(Number(tooSoon.headers['retry-after'])).toBeGreaterThan(0);

      const back = () => {
        challenge(body.challengeId).lastSentAt = new Date(Date.now() - 31_000);
      };
      back();
      const again = await resend(body.challengeId).expect(200);
      expect(again.body).toEqual({
        step: 'code',
        challengeId: body.challengeId,
        expiresIn: 300,
        sentTo: 's•••@mrb.test',
      });
      expect(sent).toHaveLength(2);
      const newCode = lastLoginCode(sent);
      if (newCode !== oldCode) {
        const old = await verify({
          challengeId: body.challengeId,
          code: oldCode,
        }).expect(400);
        expect(old.body.error.code).toBe('code_invalid');
      }

      back();
      await resend(body.challengeId).expect(200);
      back();
      await resend(body.challengeId).expect(200);
      back();
      const cap = await resend(body.challengeId).expect(429);
      expect(cap.body.error.code).toBe('too_many_attempts');

      await verify({
        challengeId: body.challengeId,
        code: lastLoginCode(sent),
      }).expect(200);
      const used = await resend(body.challengeId).expect(400);
      expect(used.body.error.code).toBe('code_expired');
    });

    it('remember this device skips the code for 30 days; a password change forgets it', async () => {
      const { body } = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
      }).expect(200);
      const ok = await verify({
        challengeId: body.challengeId,
        code: lastLoginCode(sent),
        rememberDevice: true,
      }).expect(200);
      expect(ok.body.deviceToken).toEqual(expect.any(String));
      const days =
        (new Date(ok.body.deviceTokenExpiresAt).getTime() - Date.now()) /
        86_400_000;
      expect(Math.round(days)).toBe(30);
      expect(JSON.stringify(db.trustedDevices)).not.toContain(
        ok.body.deviceToken,
      );

      const mails = sent.length;
      const skip = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
        portal: 'clinic',
        deviceToken: ok.body.deviceToken,
      }).expect(200);
      expect(skip.body.accessToken).toEqual(expect.any(String));
      expect(sent).toHaveLength(mails);
      expect(db.auditLogs.at(-1)).toMatchObject({
        data: { via: 'remembered_device' },
      });

      // A wrong or unknown device token just means the code.
      const other = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
        deviceToken: 'not-a-real-token',
      }).expect(200);
      expect(other.body.step).toBe('code');

      await http()
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${skip.body.accessToken}`)
        .send({
          currentPassword: 'staff-password',
          newPassword: 'new-password-1',
        })
        .expect(204);
      expect(db.trustedDevices).toHaveLength(0);
      const after = await raw({
        identifier: 'staff@mrb.test',
        password: 'new-password-1',
        deviceToken: ok.body.deviceToken,
      }).expect(200);
      expect(after.body.step).toBe('code');
    });

    it('admin always gets a code: no device token, and none is honoured', async () => {
      const { body } = await raw({
        identifier: 'admin@mrb.test',
        password: 'admin-password',
        portal: 'clinic',
      }).expect(200);
      expect(body.step).toBe('code');
      const ok = await verify({
        challengeId: body.challengeId,
        code: lastLoginCode(sent, 'admin@mrb.test'),
        rememberDevice: true,
      }).expect(200);
      expect(ok.body.user.role).toBe('admin');
      expect(ok.body.deviceToken).toBeUndefined();
      expect(db.trustedDevices).toHaveLength(0);

      // Even a valid staff device token does nothing for the admin.
      const staff = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
      }).expect(200);
      const staffOk = await verify({
        challengeId: staff.body.challengeId,
        code: lastLoginCode(sent, 'staff@mrb.test'),
        rememberDevice: true,
      }).expect(200);
      const again = await raw({
        identifier: 'admin@mrb.test',
        password: 'admin-password',
        deviceToken: staffOk.body.deviceToken,
      }).expect(200);
      expect(again.body.step).toBe('code');
    });

    it('a clinic account without an email gets email_required (only with the right password)', async () => {
      db.users[0].email = null;
      const right = await raw({
        identifier: '09171234567',
        password: 'staff-password',
      }).expect(403);
      expect(right.body.error.code).toBe('email_required');
      const wrong = await raw({
        identifier: '09171234567',
        password: 'nope',
      }).expect(401);
      expect(wrong.body.error.code).toBe('invalid_credentials');
      expect(sent).toHaveLength(0);
    });

    it('mail_unavailable when the server cannot send email, and nothing is left pending', async () => {
      const mail = app.get(MailService) as unknown as { canDeliver: boolean };
      mail.canDeliver = false;
      const res = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
        portal: 'clinic',
      }).expect(503);
      expect(res.body.error.code).toBe('mail_unavailable');
      expect(db.loginChallenges).toHaveLength(0);
      expect(sent).toHaveLength(0);

      // A challenge made before mail broke can't be resent either.
      mail.canDeliver = true;
      const { body } = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
      }).expect(200);
      mail.canDeliver = false;
      challenge(body.challengeId).lastSentAt = new Date(Date.now() - 31_000);
      const again = await resend(body.challengeId).expect(503);
      expect(again.body.error.code).toBe('mail_unavailable');

      // Patients don't need email to sign in.
      await raw({
        identifier: 'juan@gmail.com',
        password: 'patient-pass',
        portal: 'patient',
      }).expect(200);
    });

    it('a disabled account cannot finish the code step', async () => {
      const { body } = await raw({
        identifier: 'staff@mrb.test',
        password: 'staff-password',
      }).expect(200);
      db.users[0].isActive = false;
      const res = await verify({
        challengeId: body.challengeId,
        code: lastLoginCode(sent),
      }).expect(403);
      expect(res.body.error.code).toBe('account_disabled');
    });
  });

  describe('rate limiting', () => {
    it('locks an account after 5 wrong passwords with 429 too_many_attempts', async () => {
      for (let i = 0; i < 4; i++)
        await login('staff@mrb.test', 'wrong').expect(401);
      await login('09171234567', 'wrong').expect(401); // same account, by phone
      const locked = await login('staff@mrb.test', 'staff-password').expect(
        429,
      );
      expect(locked.body.error.code).toBe('too_many_attempts');
      expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('a successful login resets the count', async () => {
      for (let i = 0; i < 4; i++)
        await login('staff@mrb.test', 'wrong').expect(401);
      await login('staff@mrb.test', 'staff-password').expect(200);
      for (let i = 0; i < 4; i++)
        await login('staff@mrb.test', 'wrong').expect(401);
      await login('staff@mrb.test', 'staff-password').expect(200);
    });

    it('limits forgot-password requests from one address', async () => {
      for (let i = 0; i < 10; i++) {
        await request(app.getHttpServer())
          .post('/api/auth/forgot-password')
          .send({ email: 'staff@mrb.test' })
          .expect(i < 9 ? 202 : 202);
      }
      const res = await request(app.getHttpServer())
        .post('/api/auth/forgot-password')
        .send({ email: 'staff@mrb.test' })
        .expect(429);
      expect(res.body.error.code).toBe('too_many_attempts');
    });
  });
});
