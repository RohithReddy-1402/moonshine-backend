import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { DiscountTarget } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsDate, IsEnum, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, Min, ValidateIf } from 'class-validator';
import { ToUpperTrim, Trim } from '../../../common/utils/transform.util';

export class DiscountDto {
  id: string;
  title: string;
  @ApiProperty({ example: 20 })
  discountPercent: number;
  @ApiProperty({ enum: DiscountTarget })
  targetType: DiscountTarget;
  targetId: string | null;
  code: string | null;
  @ApiProperty({ enum: ['automatic', 'coupon'] })
  kind: 'automatic' | 'coupon';
  @ApiProperty({ enum: ['active', 'scheduled', 'expired', 'inactive', 'exhausted'] })
  state: 'active' | 'scheduled' | 'expired' | 'inactive' | 'exhausted';
  startDate: Date;
  endDate: Date | null;
  isActive: boolean;
  minOrderAmount: number | null;
  maxRedemptions: number | null;
  redemptionCount: number;
  createdAt: Date;
}

export class CreateDiscountDto {
  @Trim()
  @IsString()
  @Length(2, 150)
  title: string;

  @ApiProperty({ minimum: 1, maximum: 90 })
  @IsInt()
  @Min(1)
  @Max(90)
  discountPercent: number;

  @ApiProperty({ enum: DiscountTarget })
  @IsEnum(DiscountTarget)
  targetType: DiscountTarget;

  @ApiPropertyOptional({ description: 'Product id/slug or category id/slug; required unless targetType is "all"' })
  @ValidateIf((o: CreateDiscountDto) => o.targetType !== 'all')
  @IsString()
  @Length(1, 120)
  targetId?: string;

  @ApiPropertyOptional({ description: 'Set to make this a coupon code; leave empty for an automatic sale', example: 'DIWALI20' })
  @IsOptional()
  @ToUpperTrim()
  @Matches(/^[A-Z0-9_-]{3,30}$/, { message: 'code must be 3-30 letters, digits, - or _' })
  code?: string | null;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  startDate?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endDate?: Date | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Rupees' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minOrderAmount?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxRedemptions?: number | null;
}

export class UpdateDiscountDto extends PartialType(CreateDiscountDto) {}
