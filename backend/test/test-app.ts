import {
  INestApplication,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { flattenValidationErrors } from './../src/common/validation-errors.js';
import { MailMessage, MailService } from './../src/mail/mail.service.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { StorageService } from './../src/storage/storage.service.js';
import { FakePrisma } from './fake-prisma.js';
import { createFakeStorage, FakeStorage } from './fake-storage.js';

/** Each test app's sent mail, so bearer() can read clinic sign-in codes. */
const mailboxes = new WeakMap<INestApplication, MailMessage[]>();

/** The newest sign-in code in the sent mail (optionally the newest sent to `to`). */
export function lastLoginCode(sentMail: MailMessage[], to?: string): string {
  for (let i = sentMail.length - 1; i >= 0; i--) {
    const m = /^(\d{6}) is your OCULA sign-in code$/.exec(sentMail[i].subject);
    if (m && (!to || sentMail[i].to === to)) return m[1];
  }
  throw new Error('No sign-in code was emailed');
}

/** The real app (guards, filters, validation) on top of the in-memory database. */
export async function createTestApp(
  db: FakePrisma,
  sentMail: MailMessage[] = [],
  storage: FakeStorage = createFakeStorage(),
) {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .overrideProvider(StorageService)
    .useValue(storage)
    .overrideProvider(MailService)
    .useValue({
      send: async (m: MailMessage) => {
        sentMail.push(m);
      },
      // Set to false in a test to act like a deployed server without mail settings.
      canDeliver: true,
    })
    .compile();

  const app: INestApplication = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  // Same pipe as main.ts
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: (errors) =>
        new UnprocessableEntityException({
          error: {
            code: 'validation_failed',
            message: 'Please check the highlighted fields.',
            fields: flattenValidationErrors(errors),
          },
        }),
    }),
  );
  await app.init();
  mailboxes.set(app, sentMail);
  return app;
}

/**
 * POST /auth/login, then /auth/login/verify with the emailed code when a clinic account
 * gets the code step. `.expect(status)` checks the final answer, like supertest.
 */
export function signIn(app: INestApplication, body: object) {
  const run = async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send(body);
    if (res.status !== 200 || res.body.step !== 'code') return res;
    return request(app.getHttpServer())
      .post('/api/auth/login/verify')
      .send({
        challengeId: res.body.challengeId as string,
        code: lastLoginCode(mailboxes.get(app) ?? []),
      });
  };
  const done = run();
  return Object.assign(done, {
    expect: (status: number) =>
      done.then((res) => {
        if (res.status !== status) {
          throw new Error(
            `Expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`,
          );
        }
        return res;
      }),
  });
}

/**
 * Logs in (email or phone) and returns an Authorization header for the next requests.
 * Clinic accounts get the emailed code, which this reads from the sent mail.
 */
export async function bearer(
  app: INestApplication,
  identifier: string,
  password: string,
) {
  let res = await request(app.getHttpServer())
    .post('/api/auth/login')
    .send({ identifier, password })
    .expect(200);
  if (res.body.step === 'code') {
    res = await request(app.getHttpServer())
      .post('/api/auth/login/verify')
      .send({
        challengeId: res.body.challengeId as string,
        code: lastLoginCode(mailboxes.get(app) ?? []),
      })
      .expect(200);
  }
  return { Authorization: `Bearer ${res.body.accessToken as string}` };
}
