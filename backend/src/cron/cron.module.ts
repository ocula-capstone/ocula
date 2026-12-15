import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { RecallsModule } from '../recalls/recalls.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { CronController } from './cron.controller.js';

/** The nightly jobs Vercel Cron calls. */
@Module({
  imports: [AppointmentsModule, RecallsModule, ReportsModule],
  controllers: [CronController],
})
export class CronModule {}
