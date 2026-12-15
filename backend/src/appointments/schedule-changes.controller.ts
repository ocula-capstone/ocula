import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  CreateScheduleChangeDto,
  ListScheduleChangesQueryDto,
} from './schedule-changes.dto.js';
import { ScheduleChangesService } from './schedule-changes.service.js';

/** One-date doctor changes ("Dr. Daisie covers Dr. Jun at Taguig on Dec 9"). */
@ApiTags('schedules')
@ApiBearerAuth()
@Controller('schedule-changes')
export class ScheduleChangesController {
  constructor(private readonly changes: ScheduleChangesService) {}

  @Get()
  @Roles('admin', 'staff', 'optometrist')
  @ApiOperation({ summary: 'Doctor changes from today on (or for one date)' })
  @ApiOkResponse()
  list(
    @Query() query: ListScheduleChangesQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.changes.list(query, user);
  }

  @Post()
  @Roles('admin', 'staff')
  @ApiOperation({
    summary:
      "A doctor covers another's hours at a branch for one date; booked visits move to them",
  })
  @ApiCreatedResponse()
  @ApiConflictResponse({
    description: 'schedule_change_exists, covering_doctor_busy',
  })
  create(@Body() dto: CreateScheduleChangeDto, @CurrentUser() user: AuthUser) {
    return this.changes.create(dto, user);
  }

  @Delete(':id')
  @HttpCode(204)
  @Roles('admin', 'staff')
  @ApiOperation({ summary: 'Undo: the hours and moved visits go back' })
  @ApiNoContentResponse()
  @ApiConflictResponse({ description: 'invalid_status, replaced_doctor_busy' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.changes.remove(id, user);
  }
}
