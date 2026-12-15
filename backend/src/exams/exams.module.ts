import { Module } from '@nestjs/common';
import { PrescriptionsModule } from '../prescriptions/prescriptions.module.js';
import { ExamsController, MyExamsController } from './exams.controller.js';
import { ExamsService } from './exams.service.js';
import { OcrService } from './ocr.service.js';

@Module({
  imports: [PrescriptionsModule],
  controllers: [MyExamsController, ExamsController],
  providers: [ExamsService, OcrService],
})
export class ExamsModule {}
