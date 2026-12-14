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
  ValidateIf,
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

export const PAYMENT_METHODS = [
  'cash',
  'gcash',
  'card',
  'salary_deduction',
] as const;
export type PaymentMethodName = (typeof PAYMENT_METHODS)[number];

/** Senior and PWD are kept apart for BIR. */
export const DISCOUNT_TYPES = ['senior', 'pwd', 'promo', 'other'] as const;
export type DiscountTypeName = (typeof DISCOUNT_TYPES)[number];

/** Lens type and options the patient picks for a lens item. A choice only: no price of its own. */
export const LENS_OPTIONS = [
  'single_vision',
  'double_vista',
  'progressive',
  'reading',
  'photochromic',
  'transition',
  'anti_radiation',
  'anti_uv',
  'blue_cut',
] as const;
export type LensOptionName = (typeof LENS_OPTIONS)[number];

export const JOB_STATUSES = [
  'pending',
  'at_lab',
  'ready',
  'released',
  'cancelled',
] as const;
export type JobStatusName = (typeof JOB_STATUSES)[number];

export const JOB_SORTS = ['createdAt', 'releasedAt'] as const;
export type JobSortName = (typeof JOB_SORTS)[number];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = { maxDecimalPlaces: 2 };
const MAX_MONEY = 9_999_999.99;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : value;

/** A line is a product from the list (`productId`), or a typed line (`description` + `unitPrice`) with no stock. */
export class OrderItemDto {
  @ApiPropertyOptional({
    type: String,
    description: 'A product from the list. Leave out for a typed line.',
  })
  @ValidateIf(
    (o: OrderItemDto) =>
      o.productId != null || (o.description == null && o.unitPrice == null),
  )
  @IsUUID('all', {
    message: 'Choose a product, or type a description and price.',
  })
  productId?: string | null;

  @ApiPropertyOptional({
    type: String,
    example: 'Frame repair',
    description:
      'Typed lines only (no productId): what was sold, 3–120 characters.',
  })
  @ValidateIf((o: OrderItemDto) => o.productId == null)
  @Transform(trim)
  @IsString({ message: 'Type what was sold.' })
  @MinLength(3)
  @MaxLength(120)
  description?: string;

  @ApiPropertyOptional({
    type: Number,
    example: 250,
    description:
      'Typed lines only (no productId): price per piece in PHP, more than 0.',
  })
  @ValidateIf((o: OrderItemDto) => o.productId == null)
  @Type(() => Number)
  @IsNumber(MONEY, { message: 'Enter an amount with at most 2 decimals.' })
  @Min(0.01, { message: 'Enter a price above 0.' })
  @Max(MAX_MONEY)
  unitPrice?: number;

  @ApiProperty({ type: Number, minimum: 1, maximum: 100, example: 1 })
  @Type(() => Number)
  @IsInt({ message: 'Enter a whole number.' })
  @Min(1)
  @Max(100)
  quantity: number;

  @ApiPropertyOptional({
    type: [String],
    enum: LENS_OPTIONS,
    description:
      'Lens items only: the lens type and options the patient chose. No price of their own.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LENS_OPTIONS.length)
  @IsIn(LENS_OPTIONS, {
    each: true,
    message: 'Choose a lens option from the list.',
  })
  lensOptions?: LensOptionName[];
}

/** Shared by create and update. */
export class DiscountFieldsDto {
  @ApiPropertyOptional({
    type: String,
    enum: DISCOUNT_TYPES,
    nullable: true,
    description:
      'Kind of discount (senior and PWD stay separate for BIR). A discount sent without a type is saved as other.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsIn(DISCOUNT_TYPES, { message: 'Choose senior, PWD, promo or other.' })
  discountType?: DiscountTypeName | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Senior / PWD ID number or promo code.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  discountReference?: string | null;
}

export class CreateOrderDto extends DiscountFieldsDto {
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
export class UpdateOrderDto extends DiscountFieldsDto {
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

  @ApiPropertyOptional({
    type: String,
    enum: PAYMENT_METHODS,
    description:
      'If money was paid: refund all of it this way and cancel in one step.',
  })
  @IsOptional()
  @IsIn(PAYMENT_METHODS, { message: 'Choose how the money goes back.' })
  refundMethod?: PaymentMethodName;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  refundReference?: string | null;
}

export class CreateRefundDto {
  @ApiProperty({ type: Number, example: 500 })
  @Type(() => Number)
  @IsNumber(MONEY, { message: 'Enter an amount with at most 2 decimals.' })
  @Min(0.01, { message: 'Enter an amount above 0.' })
  @Max(MAX_MONEY)
  amount: number;

  @ApiProperty({ type: String, enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS, { message: 'Choose how the money goes back.' })
  method: PaymentMethodName;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Required for GCash, card and salary deduction.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  reference?: string | null;

  @ApiProperty({ type: String, example: 'Patient backed out' })
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Say why the money is given back.' })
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
  @IsIn(PAYMENT_METHODS, {
    message: 'Choose cash, GCash, card or salary deduction.',
  })
  method: PaymentMethodName;

  @ApiPropertyOptional({
    type: String,
    description:
      'Required for GCash and card (reference no.) and salary deduction (company / employee no.).',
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
    type: Boolean,
    description:
      'true: confirmed or completed orders with nothing owed. false: same as withBalance=true.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  paid?: boolean;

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

  @ApiPropertyOptional({
    type: String,
    example: '2026-12-01',
    description: 'Only job orders released on or after this Manila day.',
  })
  @IsOptional()
  @Matches(DATE_PATTERN, { message: 'Use a date like 2026-12-08.' })
  releasedFrom?: string;

  @ApiPropertyOptional({
    type: String,
    enum: JOB_SORTS,
    description:
      'createdAt (default): newest first. releasedAt: last released first, not yet released at the end.',
  })
  @IsOptional()
  @IsIn(JOB_SORTS, { message: 'Choose createdAt or releasedAt.' })
  sort?: JobSortName;
}

export class UpdateJobOrderDto extends JobOrderFieldsDto {}

export class JobOrderStatusDto {
  @ApiProperty({ type: String, enum: ['at_lab', 'ready'] })
  @IsIn(['at_lab', 'ready'], { message: 'Choose at_lab or ready.' })
  status: 'at_lab' | 'ready';
}

export class CreateJobOrderDto extends JobOrderFieldsDto {}
