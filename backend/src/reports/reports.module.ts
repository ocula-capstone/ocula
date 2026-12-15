import { Module } from '@nestjs/common';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { RevenueController } from './revenue.controller.js';
import { RevenueService } from './revenue.service.js';

@Module({
  controllers: [ReportsController, RevenueController],
  providers: [ReportsService, RevenueService],
  exports: [ReportsService],
})
export class ReportsModule {}
