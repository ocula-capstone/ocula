import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import {
  MyPatientController,
  PatientsController,
} from './patients.controller.js';
import { PatientHistoryService } from './patient-history.service.js';
import { PatientsService } from './patients.service.js';

@Module({
  imports: [AuthModule],
  controllers: [PatientsController, MyPatientController],
  providers: [PatientsService, PatientHistoryService],
  exports: [PatientsService],
})
export class PatientsModule {}
