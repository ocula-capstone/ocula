import { timingSafeEqual } from 'node:crypto';
import {
  Controller,
  Get,
  Headers,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator.js';
import { EnvironmentVariables } from '../config/env.validation.js';
import { AppointmentsService } from './appointments.service.js';

/**
 * Called by Vercel Cron (see vercel.json), not by people. Vercel sends
 * "Authorization: Bearer <CRON_SECRET>". Hidden from Swagger.
 */
@ApiExcludeController()
@Public()
@Controller('cron')
export class CronController {
  constructor(
    private readonly appointments: AppointmentsService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  @Get('no-shows')
  noShows(@Headers('authorization') authorization?: string) {
    this.assertCron(authorization);
    return this.appointments.markNoShows();
  }

  private assertCron(authorization?: string) {
    const secret = this.config.get('CRON_SECRET', { infer: true });
    if (!secret) {
      throw new ServiceUnavailableException({
        error: {
          code: 'cron_not_configured',
          message: 'CRON_SECRET is not set on the server.',
        },
      });
    }
    const expected = Buffer.from(`Bearer ${secret}`);
    const given = Buffer.from(authorization ?? '');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
      throw new UnauthorizedException({
        error: { code: 'unauthorized', message: 'Not allowed.' },
      });
    }
  }
}
