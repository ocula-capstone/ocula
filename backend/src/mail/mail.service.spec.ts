import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { MailService } from './mail.service.js';

const make = (env: Record<string, string | undefined>) =>
  new MailService({
    get: (key: string) => env[key],
  } as unknown as ConfigService<EnvironmentVariables, true>);

describe('MailService.canDeliver', () => {
  const vercel = process.env.VERCEL;
  afterEach(() => {
    if (vercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = vercel;
  });

  it('is true with mail settings, on Vercel or not', () => {
    const settings = { MAIL_USER: 'clinic@gmail.com', MAIL_APP_PASSWORD: 'x' };
    delete process.env.VERCEL;
    expect(make(settings).canDeliver).toBe(true);
    process.env.VERCEL = '1';
    expect(make(settings).canDeliver).toBe(true);
  });

  it('without mail settings: true locally (email goes to the log), false on Vercel', () => {
    delete process.env.VERCEL;
    expect(make({}).canDeliver).toBe(true);
    process.env.VERCEL = '1';
    expect(make({}).canDeliver).toBe(false);
  });
});
