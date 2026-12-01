import { PartialType } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, IsUrl, Length, Matches, Max, Min } from 'class-validator';
import { Trim } from '../../../common/utils/transform.util';

export class CategoryDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount?: number;
}

export class CreateCategoryDto {
  @Trim()
  @IsString()
  @Length(2, 80)
  name: string;

  @IsOptional()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'slug must be lowercase words separated by hyphens' })
  @Length(2, 80)
  slug?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 500)
  description?: string | null;

  @IsOptional()
  @IsUrl({ require_protocol: true, require_tld: false })
  image?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}
