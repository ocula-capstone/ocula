import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID, Matches } from 'class-validator';
import { DATE_PATTERN } from '../common/clinic-time.js';

export class FieldWorkQueueQueryDto {
  @ApiProperty({ type: String, description: 'The company being visited.' })
  @IsUUID('all', { message: 'Choose a company.' })
  companyId: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'Only visits checked in by this branch. Default: every branch you work at.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Choose a branch.' })
  branchId?: string;

  @ApiPropertyOptional({
    type: String,
    example: '2026-12-15',
    description: 'Manila date, YYYY-MM-DD. Default: today.',
  })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Use a date like 2026-12-15.' })
  date?: string;
}

export class FieldCheckInDto {
  @ApiProperty({ type: String, description: 'The company being visited.' })
  @IsUUID('all', { message: 'Choose a company.' })
  companyId: string;

  @ApiProperty({ type: String })
  @IsUUID('all', { message: 'Choose the patient.' })
  patientId: string;

  @ApiProperty({ type: String, description: 'The branch that sent the team.' })
  @IsUUID('all', { message: 'Choose a branch.' })
  branchId: string;

  @ApiPropertyOptional({
    type: String,
    description: 'The optometrist on site, if already known.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Choose an optometrist.' })
  optometristId?: string;
}
