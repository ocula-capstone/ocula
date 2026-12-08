import { timingSafeEqual } from 'node:crypto';
import {
  Controller,
  Get,
  Headers,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator.js';
import { EnvironmentVariables } from '../config/env.validation.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { RecallsService } from '../recalls/recalls.service.js';
import { ReportsService } from '../reports/reports.service.js';

/**
 * Called by Vercel Cron (see vercel.json), not by people. Vercel sends
 * "Authorization: Bearer <CRON_SECRET>". Hidden from Swagger.
 */
@ApiExcludeController()
@Public()
@Controller('cron')
export class CronController {
  private readonly logger = new Logger('Cron');

  constructor(
    private readonly appointments: AppointmentsService,
    private readonly recalls: RecallsService,
    private readonly reports: ReportsService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Nightly (21:00 Manila): no-shows, recalls, tomorrow's reminders, then the EOD reports. One failing job doesn't stop the others. */
  @Get('daily')
  async daily(@Headers('authorization') authorization?: string) {
    this.assertCron(authorization);
    const step = async <T>(name: string, job: () => Promise<T>) => {
      try {
        return await job();
      } catch (error) {
        this.logger.error(`${name} failed: ${String(error)}`);
        return { error: 'failed' as const };
      }
    };
    return {
      noShows: await step('no-shows', () => this.appointments.markNoShows()),
      recalls: await step('recalls', () => this.recalls.run()),
      reminders: await step('reminders', () =>
        this.appointments.sendReminders(),
      ),
      // Last, so it counts tonight's no-shows.
      eod: await step('eod', () => this.reports.saveAllToday()),
    };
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
