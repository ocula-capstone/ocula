import { Module } from '@nestjs/common';
import {
  AppointmentsController,
  MyAppointmentsController,
} from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { CronController } from './cron.controller.js';

@Module({
  controllers: [
    MyAppointmentsController,
    AppointmentsController,
    CronController,
  ],
  providers: [AppointmentsService],
})
export class AppointmentsModule {}
