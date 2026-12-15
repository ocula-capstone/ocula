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
  ApiConflictResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { DismissRecallDto, ListRecallsQueryDto } from './recalls.dto.js';
import { RecallsService } from './recalls.service.js';

/** Yearly checkup reminders (CRM). Staff see their own branches; the admin sees all. */
@ApiTags('recalls')
@ApiBearerAuth()
@Roles('admin', 'staff', 'optometrist')
@Controller('recalls')
export class RecallsController {
  constructor(private readonly recalls: RecallsService) {}

  @Get()
  @ApiOperation({
    summary:
      'The call list. Default: open recalls that are overdue or due within the recall window.',
  })
  list(@Query() query: ListRecallsQueryDto, @CurrentUser() user: AuthUser) {
    return this.recalls.list(query, user);
  }

  @Post('run')
  @Roles('admin')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Update recalls from the latest exams and notify due patients now (it also runs every night).',
  })
  run() {
    return this.recalls.run();
  }

  @Post(':id/contacted')
  @Roles('admin', 'staff')
  @HttpCode(200)
  @ApiOperation({ summary: 'Staff phoned or messaged the patient → notified.' })
  @ApiConflictResponse({ description: 'invalid_status' })
  contacted(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.recalls.contacted(id, user);
  }

  @Post(':id/booked')
  @Roles('admin', 'staff')
  @HttpCode(200)
  @ApiConflictResponse({ description: 'invalid_status' })
  booked(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.recalls.markBooked(id, user);
  }

  @Post(':id/dismiss')
  @Roles('admin', 'staff')
  @HttpCode(200)
  @ApiConflictResponse({ description: 'invalid_status' })
  dismiss(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DismissRecallDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.recalls.dismiss(id, dto, user);
  }
}
