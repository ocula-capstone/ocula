import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module.js';
import { RecallsModule } from '../recalls/recalls.module.js';
import { CronController } from './cron.controller.js';

/** The nightly jobs Vercel Cron calls. */
@Module({
  imports: [AppointmentsModule, RecallsModule],
  controllers: [CronController],
})
export class CronModule {}
