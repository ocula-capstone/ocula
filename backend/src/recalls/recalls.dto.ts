import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';

export const RECALL_STATUSES = [
  'pending',
  'notified',
  'booked',
  'dismissed',
] as const;
export type RecallStatusName = (typeof RECALL_STATUSES)[number];

export const RECALL_DUE = ['overdue', 'today', 'upcoming', 'all'] as const;
export type RecallDue = (typeof RECALL_DUE)[number];

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ListRecallsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({
    type: String,
    example: 'pending,notified',
    description: `One or more of ${RECALL_STATUSES.join(', ')}. Default: pending,notified (still open).`,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    (Array.isArray(value) ? value : String(value).split(','))
      .map((v) => String(v).trim())
      .filter(Boolean),
  )
  @IsIn(RECALL_STATUSES, {
    each: true,
    message: `Use ${RECALL_STATUSES.join(', ')}.`,
  })
  status?: RecallStatusName[];

  @ApiPropertyOptional({
    type: String,
    enum: RECALL_DUE,
    description:
      'overdue (before today), today, upcoming (today to the recall window) or all. Default: overdue + upcoming (the call list).',
  })
  @IsOptional()
  @IsIn(RECALL_DUE, { message: `Use ${RECALL_DUE.join(', ')}.` })
  due?: RecallDue;

  @ApiPropertyOptional({ type: String, description: 'Patient name or phone.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  search?: string;
}

export class DismissRecallDto {
  @ApiPropertyOptional({ type: String, example: 'Moved abroad' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  reason?: string;
}
