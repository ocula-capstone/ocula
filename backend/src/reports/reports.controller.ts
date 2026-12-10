import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  EodPreviewQueryDto,
  ListEodQueryDto,
  SaveEodDto,
} from './reports.dto.js';
import { ReportsService } from './reports.service.js';

/** End-of-day reports. Money totals are only shown to the admin. */
@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports/eod')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('preview')
  @Roles('admin', 'staff', 'optometrist')
  @ApiOperation({
    summary:
      "A branch's day as it is now (default today). Optometrists see only their own visits and exams; money is null except for the admin.",
  })
  @ApiOkResponse()
  preview(@Query() query: EodPreviewQueryDto, @CurrentUser() user: AuthUser) {
    return this.reports.preview(query.branchId, query.date, user);
  }

  @Post()
  @Roles('admin', 'staff')
  @ApiOperation({
    summary:
      'Save the report for a branch and day (default today). Saving again replaces it. The nightly job also saves it at 9 PM.',
  })
  @ApiCreatedResponse()
  save(@Body() dto: SaveEodDto, @CurrentUser() user: AuthUser) {
    return this.reports.save(dto.branchId, dto.date, user);
  }

  @Get()
  @Roles('admin', 'staff', 'optometrist')
  @ApiOperation({ summary: 'Saved reports, newest first (up to 90)' })
  @ApiOkResponse()
  list(@Query() query: ListEodQueryDto, @CurrentUser() user: AuthUser) {
    return this.reports.list(query, user);
  }

  @Post(':id/check')
  @Roles('admin', 'staff', 'optometrist')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Approve a saved day: sets checkedBy and checkedAt. Saving the day again clears it.',
  })
  @ApiOkResponse()
  check(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.reports.check(id, user);
  }

  @Get(':id')
  @Roles('admin', 'staff', 'optometrist')
  @ApiOkResponse()
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.reports.get(id, user);
  }
}
