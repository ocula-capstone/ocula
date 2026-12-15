import { Module } from '@nestjs/common';
import {
  AppointmentsController,
  MyAppointmentsController,
} from './appointments.controller.js';
import { AppointmentsService } from './appointments.service.js';
import { ScheduleChangesController } from './schedule-changes.controller.js';
import { ScheduleChangesService } from './schedule-changes.service.js';

@Module({
  controllers: [
    MyAppointmentsController,
    AppointmentsController,
    ScheduleChangesController,
  ],
  providers: [AppointmentsService, ScheduleChangesService],
  exports: [AppointmentsService],
})
export class AppointmentsModule {}
