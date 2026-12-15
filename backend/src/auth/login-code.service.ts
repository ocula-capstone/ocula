import {
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LIMITS, RateLimitService } from '../rate-limit/rate-limit.service.js';
import { TooManyAttemptsException } from '../rate-limit/too-many-attempts.exception.js';
import type { CodeStep } from './auth.types.js';
import { hashToken } from './token.service.js';

export const CODE_MINUTES = 5;
/** Wrong codes allowed on one challenge; then the person signs in again. */
export const MAX_CODE_ATTEMPTS = 5;
/** Wait between sends of the same challenge. */
export const RESEND_WAIT_SECONDS = 30;
/** The first email plus 3 resends. */
export const MAX_CODE_SENDS = 4;
/** A challenge can be resent (even after its code expired) for this long after sign-in. */
const CHALLENGE_LIFETIME_MINUTES = 30;
export const TRUSTED_DEVICE_DAYS = 30;

const codeExpired = () =>
  new BadRequestException({
    error: {
      code: 'code_expired',
      message: 'This code has expired. Please sign in again.',
    },
  });

const codeInvalid = (left: number) => {
  const message = `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.`;
  return new BadRequestException({
    error: { code: 'code_invalid', message, fields: { code: message } },
  });
};

/** No Retry-After: the challenge is closed, so the person signs in again. */
const tooManyCodes = (message: string) =>
  new HttpException(
    { error: { code: 'too_many_attempts', message } },
    HttpStatus.TOO_MANY_REQUESTS,
  );

const mailUnavailable = () =>
  new ServiceUnavailableException({
    error: {
      code: 'mail_unavailable',
      message: "We couldn't send your sign-in code. Please try again.",
    },
  });

const codeKey = (userId: string) => `login-code:user:${userId}`;

const codeHash = (challengeId: string, code: string) =>
  hashToken(`${challengeId}:${code}`);

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** m•••@gmail.com */
export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  return `${local.slice(0, 1)}•••@${domain}`;
}

interface CodeUser {
  id: string;
  email: string;
  fullName: string;
}

/**
 * The second sign-in step for clinic accounts: a 6-digit code by email
 * (stored only as a hash), and "remember this device" tokens that skip it.
 */
@Injectable()
export class LoginCodeService {
  private readonly logger = new Logger('LoginCode');

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly limits: RateLimitService,
  ) {}

  /** After a correct password: a new challenge (older ones stop working) and the email. */
  async start(user: CodeUser): Promise<CodeStep> {
    this.assertCanSend();
    await this.limits.assertNotLocked(codeKey(user.id));
    await this.prisma.loginChallenge.deleteMany({
      where: { userId: user.id },
    });
    const id = randomUUID();
    const code = newCode();
    const now = new Date();
    await this.prisma.loginChallenge.create({
      data: {
        id,
        userId: user.id,
        codeHash: codeHash(id, code),
        lastSentAt: now,
        expiresAt: new Date(now.getTime() + CODE_MINUTES * 60_000),
      },
    });
    try {
      await this.sendCode(user, code);
    } catch (error) {
      await this.prisma.loginChallenge.deleteMany({ where: { id } });
      throw error;
    }
    return codeStep(id, user.email);
  }

  /** A new code for the same challenge. Wrong tries so far still count. */
  async resend(challengeId: string, ip: string): Promise<CodeStep> {
    this.assertCanSend();
    await this.limits.assertNotLocked(`login-ip:${ip}`);
    const ch = await this.prisma.loginChallenge.findUnique({
      where: { id: challengeId },
    });
    const now = Date.now();
    if (
      !ch ||
      ch.usedAt ||
      now - ch.createdAt.getTime() > CHALLENGE_LIFETIME_MINUTES * 60_000
    ) {
      throw codeExpired();
    }
    if (ch.attempts >= MAX_CODE_ATTEMPTS) {
      throw tooManyCodes('Too many wrong codes. Please sign in again.');
    }
    const wait = ch.lastSentAt.getTime() + RESEND_WAIT_SECONDS * 1000 - now;
    if (wait > 0) throw new TooManyAttemptsException(Math.ceil(wait / 1000));
    if (ch.sendCount >= MAX_CODE_SENDS) {
      throw tooManyCodes(
        'We already sent several codes. Please sign in again.',
      );
    }
    const user = await this.prisma.user.findUnique({
      where: { id: ch.userId },
      select: { id: true, email: true, fullName: true, isActive: true },
    });
    if (!user || !user.isActive || !user.email) throw codeExpired();

    const code = newCode();
    // Only one resend wins if two arrive at once.
    const claimed = await this.prisma.loginChallenge.updateMany({
      where: { id: ch.id, sendCount: ch.sendCount, usedAt: null },
      data: {
        codeHash: codeHash(ch.id, code),
        sendCount: ch.sendCount + 1,
        lastSentAt: new Date(now),
        expiresAt: new Date(now + CODE_MINUTES * 60_000),
      },
    });
    if (claimed.count === 0)
      throw new TooManyAttemptsException(RESEND_WAIT_SECONDS);
    await this.sendCode({ ...user, email: user.email }, code);
    return codeStep(ch.id, user.email);
  }

  /** Checks the code and closes the challenge; returns the user to sign in. */
  async verify(challengeId: string, code: string, ip: string): Promise<string> {
    const ipKey = `login-ip:${ip}`;
    await this.limits.assertNotLocked(ipKey);
    const ch = await this.prisma.loginChallenge.findUnique({
      where: { id: challengeId },
    });
    if (!ch || ch.usedAt || ch.expiresAt.getTime() <= Date.now()) {
      throw codeExpired();
    }
    const key = codeKey(ch.userId);
    await this.limits.assertNotLocked(key);
    if (ch.attempts >= MAX_CODE_ATTEMPTS) {
      throw tooManyCodes('Too many wrong codes. Please sign in again.');
    }

    if (!sameHash(ch.codeHash, codeHash(ch.id, code))) {
      const attempts = ch.attempts + 1;
      const closed = attempts >= MAX_CODE_ATTEMPTS;
      await this.prisma.loginChallenge.updateMany({
        where: { id: ch.id, attempts: ch.attempts },
        data: { attempts, ...(closed ? { usedAt: new Date() } : {}) },
      });
      await this.limits.hit(key, LIMITS.loginCode);
      await this.limits.hit(ipKey, LIMITS.loginIp);
      if (closed) {
        throw tooManyCodes('Too many wrong codes. Please sign in again.');
      }
      throw codeInvalid(MAX_CODE_ATTEMPTS - attempts);
    }

    // Close it first, so the same code can't sign in twice at the same moment.
    const claimed = await this.prisma.loginChallenge.updateMany({
      where: { id: ch.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count === 0) throw codeExpired();
    await this.limits.clear(key);
    return ch.userId;
  }

  /** True if the token is this user's remembered device and hasn't expired. */
  async isTrustedDevice(userId: string, token?: string): Promise<boolean> {
    if (!token) return false;
    const row = await this.prisma.trustedDevice.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, userId: true, expiresAt: true },
    });
    if (!row || row.userId !== userId || row.expiresAt.getTime() <= Date.now())
      return false;
    await this.prisma.trustedDevice.update({
      where: { id: row.id },
      data: { lastUsedAt: new Date() },
    });
    return true;
  }

  async rememberDevice(
    userId: string,
    userAgent?: string,
  ): Promise<{ token: string; expiresAt: Date }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(
      Date.now() + TRUSTED_DEVICE_DAYS * 24 * 60 * 60_000,
    );
    await this.prisma.trustedDevice.create({
      data: {
        userId,
        tokenHash: hashToken(token),
        userAgent: userAgent?.slice(0, 300) ?? null,
        expiresAt,
      },
    });
    return { token, expiresAt };
  }

  private async sendCode(user: CodeUser, code: string): Promise<void> {
    try {
      await this.mail.send({
        to: user.email,
        subject: `${code} is your OCULA sign-in code`,
        text:
          `Hi ${user.fullName},\n\n` +
          `Your OCULA sign-in code is ${code}. It expires in ${CODE_MINUTES} minutes.\n\n` +
          `If you didn't just sign in, someone may know your password: change it and tell the clinic admin.\n\n` +
          `MRB Optical Clinic`,
      });
    } catch (error) {
      this.logger.error(
        `Sign-in code email failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw mailUnavailable();
    }
  }

  /** Without mail settings on the server, say so now instead of "check your email" for a code that never comes. */
  private assertCanSend(): void {
    if (this.mail.canDeliver) return;
    this.logger.error(
      'Sign-in code not sent: MAIL_USER / MAIL_APP_PASSWORD are not set on this server.',
    );
    throw mailUnavailable();
  }
}

const newCode = () => randomInt(0, 1_000_000).toString().padStart(6, '0');

const codeStep = (challengeId: string, email: string): CodeStep => ({
  step: 'code',
  challengeId,
  expiresIn: CODE_MINUTES * 60,
  sentTo: maskEmail(email),
});
