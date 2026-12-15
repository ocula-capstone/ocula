import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { DATE_PATTERN } from '../common/clinic-time.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

export class CreateScheduleChangeDto {
  @ApiProperty({ example: '2026-12-09', description: 'The Manila day.' })
  @Matches(DATE_PATTERN, { message: 'Use a date like 2026-12-09.' })
  date!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  branchId!: string;

  @ApiProperty({ format: 'uuid', description: 'The doctor who covers.' })
  @IsUUID()
  optometristId!: string;

  @ApiProperty({ format: 'uuid', description: 'The doctor who is away.' })
  @IsUUID()
  replacesId!: string;

  @ApiPropertyOptional({ example: 'Seminar' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class ListScheduleChangesQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({
    example: '2026-12-09',
    description: 'One Manila day.',
  })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Use a date like 2026-12-09.' })
  date?: string;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'From this Manila day (inclusive). Default: today.',
  })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Use a date like 2026-12-01.' })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'To this Manila day (inclusive).',
  })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Use a date like 2026-12-31.' })
  to?: string;
}
