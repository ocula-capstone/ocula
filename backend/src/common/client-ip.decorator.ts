import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/**
 * The caller's network address. On Vercel, x-real-ip is set by Vercel itself (a client
 * can't fake it), so it wins; x-forwarded-for's first entry is the fallback elsewhere.
 */
export const ClientIp = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx.switchToHttp().getRequest<Request>();
    const real = req.headers['x-real-ip'];
    const realIp = (Array.isArray(real) ? real[0] : real)?.trim();
    if (realIp) return realIp;
    const forwarded = req.headers['x-forwarded-for'];
    const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)
      ?.split(',')[0]
      ?.trim();
    return first || req.socket.remoteAddress || 'unknown';
  },
);
