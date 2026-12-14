import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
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
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { ClientIp } from '../common/client-ip.decorator.js';
import { LIMITS, RateLimitService } from '../rate-limit/rate-limit.service.js';
import {
  CompanyNameDto,
  ListCompaniesQueryDto,
  MergeCompanyDto,
  SearchCompaniesQueryDto,
} from './companies.dto.js';
import { CompaniesService, type CompanyRef } from './companies.service.js';
import { FieldCheckInDto, FieldWorkQueueQueryDto } from './field-work.dto.js';
import { FieldWorkService } from './field-work.service.js';

/** The company list, for clinic accounts. */
@ApiTags('companies')
@ApiBearerAuth()
@Roles('admin', 'staff', 'optometrist')
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  @ApiOkResponse({
    description:
      'Paged list with patientCount: { items, total, page, pageSize }.',
  })
  list(@Query() query: ListCompaniesQueryDto) {
    return this.companies.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.companies.get(id);
  }

  @Post()
  @Roles('admin', 'staff')
  @ApiCreatedResponse({ description: 'The new company.' })
  @ApiConflictResponse({
    description:
      'company_exists, with error.existing = { id, name } to use instead.',
  })
  create(@Body() dto: CompanyNameDto, @CurrentUser() actor: AuthUser) {
    return this.companies.create(dto.name, actor.id);
  }

  @Patch(':id')
  @Roles('admin')
  @ApiOkResponse({ description: 'Renamed. Admin only.' })
  @ApiConflictResponse({ description: 'company_exists' })
  rename(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompanyNameDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.companies.rename(id, dto.name, actor.id);
  }

  @Post(':id/merge')
  @Roles('admin')
  @HttpCode(200)
  @ApiOkResponse({
    description:
      'Moves patients and field visits to intoId and deletes this company. Returns the kept company. Admin only.',
  })
  merge(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MergeCompanyDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.companies.merge(id, dto.intoId, actor.id);
  }

  @Delete(':id')
  @Roles('admin')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Deleted. Admin only.' })
  @ApiConflictResponse({ description: 'company_in_use: merge it instead.' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthUser,
  ): Promise<void> {
    await this.companies.remove(id, actor.id);
  }
}

/** Company search for /register/company. No login needed; limited per network address. */
@ApiTags('catalog')
@Public()
@Controller('catalog/companies')
export class PublicCompaniesController {
  constructor(
    private readonly companies: CompaniesService,
    private readonly limits: RateLimitService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Up to 5 companies whose name contains the text (3+ letters).',
  })
  @ApiOkResponse({ description: '[{ id, name }]' })
  @ApiTooManyRequestsResponse({ description: 'too_many_attempts' })
  async search(
    @Query() query: SearchCompaniesQueryDto,
    @ClientIp() ip: string,
  ): Promise<CompanyRef[]> {
    const key = `company-search-ip:${ip}`;
    await this.limits.assertNotLocked(key);
    await this.limits.hit(key, LIMITS.companySearchIp);
    return this.companies.search(query.search);
  }
}

/** The Field work tab on Appointments. */
@ApiTags('field-work')
@ApiBearerAuth()
@Roles('admin', 'staff', 'optometrist')
@Controller('field-work')
export class FieldWorkController {
  constructor(private readonly fieldWork: FieldWorkService) {}

  @Get('queue')
  @ApiOkResponse({
    description:
      "The company's patients with that day's status: registered, waiting, in_exam or done.",
  })
  queue(@Query() query: FieldWorkQueueQueryDto, @CurrentUser() user: AuthUser) {
    return this.fieldWork.queue(query, user);
  }

  @Post('check-in')
  @Roles('admin', 'staff')
  @ApiCreatedResponse({
    description: 'A checked-in field_visit appointment starting now.',
  })
  @ApiConflictResponse({ description: 'already_checked_in or other_company' })
  checkIn(@Body() dto: FieldCheckInDto, @CurrentUser() user: AuthUser) {
    return this.fieldWork.checkIn(dto, user);
  }
}
