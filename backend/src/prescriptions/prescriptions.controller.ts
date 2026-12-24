import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  CreatePrescriptionDto,
  ListPrescriptionsQueryDto,
  UpdatePrescriptionDto,
} from './prescriptions.dto.js';
import { PrescriptionsService } from './prescriptions.service.js';

/**
 * Prescriptions are shared across branches. An optometrist or the admin can correct one;
 * each correction is in the audit log with before and after.
 * Values are numbers (or null); expiresAt is a Manila date.
 */
@ApiTags('prescriptions')
@ApiBearerAuth()
@Controller('prescriptions')
export class PrescriptionsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Post()
  @Roles('staff', 'optometrist')
  @ApiCreatedResponse({
    description:
      'The final prescription for an exam { examId, prescribedById?, final numbers? } (finalizes a draft exam and moves the visit to exam_done), or an outside prescription { patientId, type, values }.',
  })
  create(@Body() dto: CreatePrescriptionDto, @CurrentUser() user: AuthUser) {
    return this.prescriptions.create(dto, user);
  }

  @Get()
  @Roles('admin', 'staff', 'optometrist')
  @ApiOkResponse({ description: 'Paged list, newest first.' })
  list(@Query() query: ListPrescriptionsQueryDto) {
    return this.prescriptions.list(query);
  }

  @Get(':id')
  @Roles('admin', 'staff', 'optometrist')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.prescriptions.get(id);
  }

  @Patch(':id')
  @Roles('admin', 'optometrist')
  @ApiOkResponse({
    description:
      'Corrects a prescription: numbers, type, expiresAt, notes or prescribedById. Send only what changes. The linked exam is not changed.',
  })
  @ApiForbiddenResponse({
    description: "branch_forbidden (the exam is from another doctor's branch)",
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePrescriptionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.prescriptions.update(id, dto, user);
  }
}

/** The logged-in patient's own prescriptions. */
@ApiTags('me')
@ApiBearerAuth()
@Roles('patient')
@Controller('me/prescriptions')
export class MyPrescriptionsController {
  constructor(private readonly prescriptions: PrescriptionsService) {}

  @Get()
  @ApiOkResponse({ description: 'Newest first, each with isExpired.' })
  mine(@CurrentUser() user: AuthUser) {
    return this.prescriptions.mine(user);
  }
}
