import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '../generated/prisma/client.js';
import { EnvironmentVariables } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AccessTokenPayload, TokenPair } from './auth.types.js';

const invalidRefresh = () =>
  new UnauthorizedException({
    error: {
      code: 'invalid_refresh_token',
      message: 'Your session has ended. Please log in again.',
    },
  });

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * A refresh token rotated less than this long ago may be used again: the client gets a new
 * pair in the same session instead of being logged out. This covers a lost response (phone
 * drops off Wi-Fi mid-refresh) and two tabs refreshing at once. Past it, reuse is theft.
 */
export const REFRESH_REUSE_GRACE_MS = 30_000;

/**
 * Access tokens: short-lived JWTs (15 min).
 * Refresh tokens: random strings stored only as a SHA-256 hash. Using one revokes it and
 * issues a new one in the same "family" (the session); `replacedBy` marks that it was rotated.
 * Within REFRESH_REUSE_GRACE_MS of that rotation it may be used again for another pair in the
 * same session, unless the session was ended (logout, password change, reuse caught). Any
 * other use of a revoked token (a sign it was stolen) revokes the whole family.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  private get accessTtl(): number {
    return this.config.get('ACCESS_TOKEN_TTL_SECONDS', { infer: true });
  }

  private refreshExpiry(): Date {
    const days = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  }

  /** New session after login or register. */
  async issue(
    user: { id: string; role: Role },
    userAgent?: string,
  ): Promise<TokenPair> {
    return this.createPair(user, randomUUID(), userAgent);
  }

  /** Exchange a refresh token for a new pair. Returns the user id it belonged to. */
  async rotate(
    refreshToken: string,
    userAgent?: string,
  ): Promise<TokenPair & { userId: string }> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: { select: { id: true, role: true, isActive: true } } },
    });
    if (!stored) throw invalidRefresh();

    if (stored.expiresAt <= new Date() || !stored.user.isActive) {
      await this.revokeFamily(stored.familyId);
      throw invalidRefresh();
    }

    let rotated = {
      revokedAt: stored.revokedAt,
      replacedBy: stored.replacedBy,
    };
    if (!rotated.revokedAt) {
      // Revoke it and name its successor in one step, only if nobody else did in the meantime.
      const nextId = randomUUID();
      const revoked = await this.prisma.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedBy: nextId },
      });
      if (revoked.count === 1) {
        const pair = await this.createPair(
          stored.user,
          stored.familyId,
          userAgent,
          nextId,
        );
        return { ...pair, userId: stored.user.id };
      }
      // Another request rotated it a moment ago (e.g. two tabs): look again.
      const now = await this.prisma.refreshToken.findUnique({
        where: { id: stored.id },
        select: { revokedAt: true, replacedBy: true },
      });
      rotated = {
        revokedAt: now?.revokedAt ?? null,
        replacedBy: now?.replacedBy ?? null,
      };
    }

    if (await this.inGrace(stored.familyId, rotated)) {
      // Same session, a fresh pair. Nothing is revoked: the pair from the first use stays
      // valid too, so a tab that did get it keeps working.
      const pair = await this.createPair(
        stored.user,
        stored.familyId,
        userAgent,
      );
      return { ...pair, userId: stored.user.id };
    }

    // Reuse of an old token: end every session in this family.
    await this.revokeFamily(stored.familyId);
    throw invalidRefresh();
  }

  /**
   * Rotated (not revoked by logout or a security event) less than REFRESH_REUSE_GRACE_MS ago,
   * and the session is still alive: no token in the family was revoked without a successor.
   */
  private async inGrace(
    familyId: string,
    token: { revokedAt: Date | null; replacedBy: string | null },
  ): Promise<boolean> {
    if (!token.revokedAt || !token.replacedBy) return false;
    if (Date.now() - token.revokedAt.getTime() >= REFRESH_REUSE_GRACE_MS)
      return false;
    const ended = await this.prisma.refreshToken.count({
      where: { familyId, revokedAt: { not: null }, replacedBy: null },
    });
    return ended === 0;
  }

  /** Logout: revoke this session. Unknown tokens are ignored. */
  async revoke(refreshToken: string): Promise<void> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      select: { familyId: true },
    });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  /** End every session of this user, except `keepSessionId` if given. */
  async revokeAllForUser(
    userId: string,
    keepSessionId?: string,
  ): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(keepSessionId ? { familyId: { not: keepSessionId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    // Remembered devices go too: the next sign-in on any device needs a code again.
    await this.prisma.trustedDevice.deleteMany({ where: { userId } });
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async createPair(
    user: { id: string; role: Role },
    familyId: string,
    userAgent?: string,
    id: string = randomUUID(),
  ): Promise<TokenPair> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      role: user.role,
      sid: familyId,
    };
    const accessToken = await this.jwt.signAsync(payload, {
      expiresIn: this.accessTtl,
    });

    const refreshToken = randomBytes(32).toString('base64url');
    await this.prisma.refreshToken.create({
      data: {
        id,
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        familyId,
        expiresAt: this.refreshExpiry(),
        userAgent: userAgent?.slice(0, 255),
      },
      select: { id: true },
    });

    return { accessToken, refreshToken, expiresIn: this.accessTtl };
  }
}
