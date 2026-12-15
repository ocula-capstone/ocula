import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PageQueryDto } from '../common/pagination.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CompanyNameDto {
  @ApiProperty({ type: String, example: 'Acme Corporation' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the company name.' })
  @MaxLength(120)
  name: string;
}

export class MergeCompanyDto {
  @ApiProperty({
    type: String,
    description:
      'The company to keep. Patients and field visits move to it; this one is deleted.',
  })
  @IsUUID('all', { message: 'Choose the company to keep.' })
  intoId: string;
}

export class ListCompaniesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, description: 'Part of the name.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    type: String,
    enum: ['name', 'patients'],
    description: 'name (A–Z, default) or patients (most patients first).',
  })
  @IsOptional()
  @IsIn(['name', 'patients'], { message: 'Use name or patients.' })
  sort?: 'name' | 'patients';
}

export class SearchCompaniesQueryDto {
  @ApiProperty({
    type: String,
    example: 'acm',
    description: 'At least 3 letters of the company name.',
  })
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Type at least 3 letters.' })
  @MaxLength(100)
  search: string;
}
