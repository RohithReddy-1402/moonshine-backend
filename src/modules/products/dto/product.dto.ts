import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { ProductStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { ToBoolean, Trim } from '../../../common/utils/transform.util';

export const CUSTOMIZATION_TYPES = ['text', 'select', 'color', 'textarea'] as const;
export type CustomizationType = (typeof CUSTOMIZATION_TYPES)[number];

export class CustomizationFieldDto {
  @Trim()
  @IsString()
  @Length(1, 40)
  id: string;

  @Trim()
  @IsString()
  @Length(1, 80)
  label: string;

  @ApiProperty({ enum: CUSTOMIZATION_TYPES })
  @IsIn(CUSTOMIZATION_TYPES)
  type: CustomizationType;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  options?: string[];

  @IsBoolean()
  required: boolean;

  @IsOptional()
  @IsString()
  @Length(0, 200)
  helpText?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  maxLength?: number;
}

export class VariantInputDto {
  @IsOptional()
  @IsString()
  id?: string;

  @Trim()
  @IsString()
  @Length(1, 100)
  name: string;

  @ApiProperty({ description: 'Rupees' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  price: number;

  @ApiPropertyOptional({ description: 'Rupees; must be below price' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  salePrice?: number | null;

  @IsInt()
  @Min(0)
  stock: number;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 60)
  sku?: string;
}

export class VariantDto {
  id: string;
  name: string;
  price: number;
  salePrice: number | null;
  stock: number;
  sku: string | null;
}

export class ProductDto {
  id: string;
  slug: string;
  name: string;
  @ApiProperty({ description: 'Category slug' })
  category: string;
  categoryId: string;
  categoryName: string;
  subcategory: string | null;
  description: string;
  @ApiProperty({ description: 'List price in rupees' })
  price: number;
  @ApiProperty({ description: 'Price the customer pays when lower than price, else null', nullable: true })
  salePrice: number | null;
  discountPercent: number;
  isSale: boolean;
  images: string[];
  stock: number;
  variants: VariantDto[];
  dimensions: string | null;
  weight: string | null;
  materials: string | null;
  fragranceInfo: string | null;
  colorOptions: string[];
  customizationFields: CustomizationFieldDto[];
  careInstructions: string | null;
  shippingInfo: string | null;
  tags: string[];
  isFeatured: boolean;
  isBestseller: boolean;
  isNewArrival: boolean;
  @ApiProperty({ enum: ProductStatus })
  status: ProductStatus;
  rating: number | null;
  reviewCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export class AdminProductDto extends ProductDto {
  @ApiProperty({ description: 'Sale price set by the admin (before automatic discounts)', nullable: true })
  manualSalePrice: number | null;
}

export class RatingSummaryDto {
  average: number | null;
  count: number;
  @ApiProperty({ example: { '5': 10, '4': 2, '3': 0, '2': 0, '1': 0 } })
  distribution: Record<string, number>;
}

export class ProductDetailDto {
  product: ProductDto;
  relatedProducts: ProductDto[];
  ratingSummary: RatingSummaryDto;
}

export const PRODUCT_SORTS = ['newest', 'price-low', 'price-high', 'name-az', 'name-za', 'rating', 'popular'] as const;

export class ProductQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Category slug or id; also "new-arrivals" and "sale"' })
  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 100)
  search?: string;

  @IsOptional()
  @IsString()
  tag?: string;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  featured?: boolean;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  bestseller?: boolean;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  newArrival?: boolean;

  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  sale?: boolean;

  @ApiPropertyOptional({ description: 'Rupees' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ description: 'Rupees' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ enum: PRODUCT_SORTS })
  @IsOptional()
  @IsIn(PRODUCT_SORTS)
  sort?: (typeof PRODUCT_SORTS)[number];
}

export class AdminProductQueryDto extends ProductQueryDto {
  @ApiPropertyOptional({ enum: ProductStatus })
  @IsOptional()
  @IsIn(Object.values(ProductStatus))
  status?: ProductStatus;

  @ApiPropertyOptional({ description: 'Only products with stock at or below 5' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  lowStock?: boolean;
}

export class CreateProductDto {
  @Trim()
  @IsString()
  @Length(2, 200)
  name: string;

  @IsOptional()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: 'slug must be lowercase words separated by hyphens' })
  @Length(2, 120)
  slug?: string;

  @ApiProperty({ description: 'Category id or slug' })
  @IsString()
  @Length(1, 120)
  category: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 100)
  subcategory?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 5000)
  description?: string;

  @ApiProperty({ description: 'Rupees' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(10_000_000)
  price: number;

  @ApiPropertyOptional({ description: 'Rupees; null clears it', nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  salePrice?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsUrl({ require_protocol: true, require_tld: false }, { each: true })
  images?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => VariantInputDto)
  variants?: VariantInputDto[];

  @IsOptional() @Trim() @IsString() @Length(0, 100) dimensions?: string;
  @IsOptional() @Trim() @IsString() @Length(0, 50) weight?: string;
  @IsOptional() @Trim() @IsString() @Length(0, 300) materials?: string;
  @IsOptional() @Trim() @IsString() @Length(0, 300) fragranceInfo?: string;
  @IsOptional() @Trim() @IsString() @Length(0, 1000) careInstructions?: string;
  @IsOptional() @Trim() @IsString() @Length(0, 500) shippingInfo?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  colorOptions?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CustomizationFieldDto)
  customizationFields?: CustomizationFieldDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  tags?: string[];

  @IsOptional() @IsBoolean() isFeatured?: boolean;
  @IsOptional() @IsBoolean() isBestseller?: boolean;
  @IsOptional() @IsBoolean() isNewArrival?: boolean;

  @ApiPropertyOptional({ enum: ProductStatus })
  @IsOptional()
  @IsIn(Object.values(ProductStatus))
  status?: ProductStatus;
}

export class UpdateProductDto extends PartialType(CreateProductDto) {}

export class VariantStockDto {
  @IsString()
  id: string;

  @IsInt()
  @Min(0)
  stock: number;
}

export class UpdateStockDto {
  @ApiPropertyOptional({ description: 'Used when the product has no variants' })
  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantStockDto)
  variants?: VariantStockDto[];
}
