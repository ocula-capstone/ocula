import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';
import { IsPhMobile } from '../common/phone.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const lowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
/** "" from an empty form field means "not given" when creating, and "clear it" when editing. */
const emptyToNull = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? null : value;
const toBool = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

/** Fields staff fill in on the patient file. Shared by create and edit. */
class PatientFields {
  @ApiPropertyOptional({
    type: String,
    example: '0917 123 4567',
    description: 'Contact number. Not unique.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsString()
  @IsPhMobile()
  phone?: string | null;

  @ApiPropertyOptional({
    type: String,
    example: '1985-07-02',
    description: 'YYYY-MM-DD, in the past.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsISO8601({ strict: true }, { message: 'Enter a valid date.' })
  birthDate?: string | null;

  @ApiPropertyOptional({ type: String, enum: ['male', 'female'] })
  @IsOptional()
  @Transform(emptyToNull)
  @IsIn(['male', 'female', null], { message: 'Choose male or female.' })
  sex?: 'male' | 'female' | null;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  address?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  occupation?: string | null;

  @ApiPropertyOptional({
    type: String,
    description:
      'Employer, from the company search (GET /companies). null clears it. Wins over companyName.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsUUID('all', { message: 'Choose a company from the list.' })
  companyId?: string | null;

  @ApiPropertyOptional({
    type: String,
    description:
      'Older forms: the employer as typed. Matched to the company list (case and punctuation ignored); a company not on the list is added.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  companyName?: string | null;

  @ApiPropertyOptional({
    type: String,
    description: 'Branch where the file was opened.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsUUID()
  homeBranchId?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  notes?: string | null;
}

export const PATIENT_STATUSES = [
  'has_balance',
  'overdue_recall',
  'due_today',
] as const;
export type PatientStatusFilter = (typeof PATIENT_STATUSES)[number];

export class CreatePatientDto extends PatientFields {
  @ApiProperty({ type: String, example: 'Rosa Dela Cruz' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the full name.' })
  @MaxLength(120)
  fullName: string;

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'True when the patient agreed to the Data Privacy Notice (e.g. signed the form). Saves the consent with you as the recorder.',
  })
  @IsOptional()
  @IsBoolean()
  privacyConsent?: boolean;
}

export class UpdatePatientDto extends PatientFields {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the full name.' })
  @MaxLength(120)
  fullName?: string;
}

/** What a patient may change on their own file. */
export class UpdateMyPatientDto {
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  address?: string | null;

  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  occupation?: string | null;

  @ApiPropertyOptional({
    type: String,
    description: 'Your employer, from GET /catalog/companies. null clears it.',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @IsUUID('all', { message: 'Choose your company from the list.' })
  companyId?: string | null;

  @ApiPropertyOptional({
    type: String,
    description:
      'Older forms: the employer as typed. Must match a listed company (422 otherwise: ask the staff to add it).',
  })
  @IsOptional()
  @Transform(emptyToNull)
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  companyName?: string | null;
}

export class GivePortalAccessDto {
  @ApiPropertyOptional({
    type: String,
    example: '0917 123 4567',
    description:
      "The login phone. Defaults to the file's contact number. Must not be used by another account.",
  })
  @IsOptional()
  @IsString()
  @IsPhMobile()
  phone?: string;

  @ApiPropertyOptional({
    type: String,
    description: 'Optional; lets the patient use "Forgot password".',
  })
  @IsOptional()
  @Transform(lowerTrim)
  @IsEmail({}, { message: 'Enter a valid email address.' })
  @MaxLength(254)
  email?: string;
}

export class ListPatientsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    type: String,
    description: 'Name, phone, email or patient number (P-000123 or 123).',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'One or more branch ids, comma-separated: files whose home branch is any of them. Files with no home branch are left out.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    (Array.isArray(value) ? value : String(value).split(','))
      .map((v) => String(v).trim())
      .filter(Boolean),
  )
  @IsUUID('all', { each: true, message: 'Use branch ids.' })
  homeBranchId?: string[];

  @ApiPropertyOptional({
    type: Boolean,
    description: 'true: has a portal login; false: file only.',
  })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  hasAccount?: boolean;

  @ApiPropertyOptional({
    type: String,
    description: 'Patients of this company.',
  })
  @IsOptional()
  @IsUUID('all', { message: 'Use a company id.' })
  companyId?: string;

  @ApiPropertyOptional({
    type: Boolean,
    description: 'true: company patients; false: walk-ins (no company).',
  })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  hasCompany?: boolean;

  @ApiPropertyOptional({
    type: String,
    description:
      'Older screens: the company name (case and punctuation ignored).',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  companyName?: string;

  @ApiPropertyOptional({
    type: String,
    enum: ['today', '7d', '30d'],
    description:
      'Last visit (checked in) today, in the last 7 days or in the last 30 days.',
  })
  @IsOptional()
  @IsIn(['today', '7d', '30d'], { message: 'Use today, 7d or 30d.' })
  lastVisit?: 'today' | '7d' | '30d';

  @ApiPropertyOptional({
    type: String,
    example: 'has_balance,overdue_recall',
    description:
      'One or more, comma-separated; a patient matching any of them is shown. has_balance: money still owed on confirmed orders. overdue_recall: checkup due before today. due_today: checkup due today.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    (Array.isArray(value) ? value : String(value).split(','))
      .map((v) => String(v).trim())
      .filter(Boolean),
  )
  @IsIn(PATIENT_STATUSES, {
    each: true,
    message: 'Use has_balance, overdue_recall or due_today.',
  })
  status?: PatientStatusFilter[];

  @ApiPropertyOptional({
    type: String,
    enum: ['name', 'recent', 'balance', 'next_recall'],
    description:
      'name (A–Z, default), recent (last visit first), balance (highest first) or next_recall (soonest checkup first).',
  })
  @IsOptional()
  @IsIn(['name', 'recent', 'balance', 'next_recall'], {
    message: 'Use name, recent, balance or next_recall.',
  })
  sort?: 'name' | 'recent' | 'balance' | 'next_recall';
}
