import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';

export const ORDER_STATUSES = [
  'draft',
  'confirmed',
  'completed',
  'cancelled',
] as const;
export type OrderStatusName = (typeof ORDER_STATUSES)[number];

export const PAYMENT_METHODS = ['cash', 'gcash', 'card'] as const;
export type PaymentMethodName = (typeof PAYMENT_METHODS)[number];

export const JOB_STATUSES = [
  'pending',
  'at_lab',
  'ready',
  'released',
  'cancelled',
] as const;
export type JobStatusName = (typeof JOB_STATUSES)[number];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = { maxDecimalPlaces: 2 };
const MAX_MONEY = 9_999_999.99;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

export class OrderItemDto {
  @ApiProperty({ type: String })
  @IsUUID()
  productId: string;

  @ApiProperty({ type: Number, minimum: 1, maximum: 100, example: 1 })
  @Type(() => Number)
  @IsInt({ message: 'Enter a whole number.' })
  @Min(1)
  @Max(100)
  quantity: number;
}

export class CreateOrderDto {
  @ApiProperty({ type: String })
  @IsUUID()
  patientId: string;

  @ApiProperty({ type: String })
  @IsUUID()
  branchId: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: "One of this patient's prescriptions (for lenses).",
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsUUID()
  prescriptionId?: string | null;

  @ApiProperty({ type: [OrderItemDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Add at least one item.' })
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @ApiPropertyOptional({
    type: Number,
    example: 0,
    description: 'Peso discount on the whole order.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(MONEY, { message: 'Enter an amount with at most 2 decimals.' })
  @Min(0)
  @Max(MAX_MONEY)
  discount?: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

/** Drafts only. Sending items replaces the whole list. */
export class UpdateOrderDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @IsUUID()
  prescriptionId?: string | null;

  @ApiPropertyOptional({ type: [OrderItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'Add at least one item.' })
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items?: OrderItemDto[];

  @ApiPropertyOptional({ type: Number })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(MONEY, { message: 'Enter an amount with at most 2 decimals.' })
  @Min(0)
  @Max(MAX_MONEY)
  discount?: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class JobOrderFieldsDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Essilor Makati',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  lab?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '2026-12-08',
    description: 'Promised pickup day (Manila).',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @Matches(DATE_PATTERN, { message: 'Use a date like 2026-12-08.' })
  promisedDate?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class ConfirmOrderDto extends JobOrderFieldsDto {
  @ApiPropertyOptional({
    type: Boolean,
    description: 'Also open a job order (glasses to make).',
  })
  @IsOptional()
  @IsBoolean()
  createJobOrder?: boolean;
}

export class CancelOrderDto {
  @ApiProperty({ type: String, example: 'Patient changed their mind' })
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Say why the order is cancelled.' })
  @MaxLength(500)
  reason: string;
}

export class CreatePaymentDto {
  @ApiProperty({ type: Number, example: 1500 })
  @Type(() => Number)
  @IsNumber(MONEY, { message: 'Enter an amount with at most 2 decimals.' })
  @Min(0.01, { message: 'Enter an amount above 0.' })
  @Max(MAX_MONEY)
  amount: number;

  @ApiProperty({ type: String, enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS, { message: 'Choose cash, GCash or card.' })
  method: PaymentMethodName;

  @ApiPropertyOptional({
    type: String,
    description: 'Required for GCash and card.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  reference?: string | null;
}

export class ListOrdersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  patientId?: string;

  @ApiPropertyOptional({ type: String, enum: ORDER_STATUSES })
  @IsOptional()
  @IsIn(ORDER_STATUSES, { message: 'Choose a valid status.' })
  status?: OrderStatusName;

  @ApiPropertyOptional({
    type: Boolean,
    description: 'Only orders with money still owed.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  withBalance?: boolean;

  @ApiPropertyOptional({
    type: String,
    description: 'Order number: OR-000123 or 123.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  search?: string;

  @ApiPropertyOptional({ type: String, example: '2026-12-01' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Use a date like 2026-12-01.' })
  from?: string;

  @ApiPropertyOptional({ type: String, example: '2026-12-31' })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Use a date like 2026-12-31.' })
  to?: string;
}

export class ListJobOrdersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional({ type: String, enum: JOB_STATUSES })
  @IsOptional()
  @IsIn(JOB_STATUSES, { message: 'Choose a valid status.' })
  status?: JobStatusName;

  @ApiPropertyOptional({
    type: String,
    description: 'Job number: JO-000123 or 123.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(20)
  search?: string;
}

export class UpdateJobOrderDto extends JobOrderFieldsDto {}

export class JobOrderStatusDto {
  @ApiProperty({ type: String, enum: ['at_lab', 'ready'] })
  @IsIn(['at_lab', 'ready'], { message: 'Choose at_lab or ready.' })
  status: 'at_lab' | 'ready';
}

export class CreateJobOrderDto extends JobOrderFieldsDto {}
