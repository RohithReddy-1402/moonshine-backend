import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReviewStatus } from '@prisma/client';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsEnum, IsInt, IsOptional, IsString, IsUrl, Length, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { ToBoolean, ToLowerTrim, ToUpperTrim, Trim } from '../../../common/utils/transform.util';

export class ReviewDto {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  customerName: string;
  rating: number;
  comment: string;
  images: string[];
  verifiedPurchase: boolean;
  isFeatured: boolean;
  createdAt: Date;
}

export class AdminReviewDto extends ReviewDto {
  orderId: string | null;
  customerEmail: string | null;
  @ApiProperty({ enum: ReviewStatus })
  status: ReviewStatus;
}

export class ReviewQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Product id or slug' })
  @IsOptional()
  @IsString()
  productId?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  featured?: boolean;
}

export class AdminReviewQueryDto extends ReviewQueryDto {
  @ApiPropertyOptional({ enum: ReviewStatus })
  @IsOptional()
  @IsEnum(ReviewStatus)
  status?: ReviewStatus;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 100)
  search?: string;
}

export class CreateReviewDto {
  @ApiProperty({ description: 'Product id or slug' })
  @IsString()
  @Length(1, 120)
  productId: string;

  @ApiPropertyOptional({ example: 'ORD-2026-00001' })
  @IsOptional()
  @ToUpperTrim()
  @IsString()
  @Length(3, 40)
  orderId?: string;

  @ApiPropertyOptional({ description: 'Phone or email used on the order; proves a verified purchase for guests' })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(4, 120)
  contact?: string;

  @Trim()
  @IsString()
  @Length(2, 100)
  customerName: string;

  @IsOptional()
  @ToLowerTrim()
  @IsEmail()
  customerEmail?: string;

  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @Trim()
  @IsString()
  @Length(10, 2000)
  comment: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUrl({ require_protocol: true, require_tld: false }, { each: true })
  images?: string[];
}

export class ModerateReviewDto {
  @ApiPropertyOptional({ enum: ReviewStatus })
  @IsOptional()
  @IsEnum(ReviewStatus)
  status?: ReviewStatus;

  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(10, 2000)
  comment?: string;
}

export class CreateReviewResponseDto {
  review: ReviewDto;
  message: string;
}
