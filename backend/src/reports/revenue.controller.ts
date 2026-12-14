import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { EodPreviewQueryDto } from './reports.dto.js';
import { ReportsService } from './reports.service.js';
import { RevenueService } from './revenue.service.js';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports/revenue')
export class RevenueController {
  constructor(
    private readonly reports: ReportsService,
    private readonly revenue: RevenueService,
  ) {}

  @Get()
  @Roles('admin', 'staff', 'optometrist')
  @ApiOperation({
    summary:
      "A branch's revenue for one day (default today): sales, items, discounts by type, collections by method, cancellations, refunds and receivables with aging. PHP.",
  })
  @ApiOkResponse()
  get(@Query() query: EodPreviewQueryDto, @CurrentUser() user: AuthUser) {
    return this.revenue.build(
      query.branchId,
      this.reports.day(query.date),
      user,
    );
  }
}
