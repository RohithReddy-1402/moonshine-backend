import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsObject, IsOptional, IsString, Length, Max, Min, ValidateNested } from 'class-validator';
import { ToUpperTrim } from '../../../common/utils/transform.util';

export class CartItemDto {
  @IsString()
  @Length(1, 120)
  productId: string;

  @IsOptional()
  @IsString()
  @Length(1, 120)
  variantId?: string;

  @IsInt()
  @Min(1)
  @Max(50)
  quantity: number;

  @ApiPropertyOptional({ example: { 'Custom Lid Message': 'Happy Birthday!' }, description: 'Keys are field labels or ids' })
  @IsOptional()
  @IsObject()
  customization?: Record<string, string>;
}

export class QuoteRequestDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Your cart is empty.' })
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CartItemDto)
  items: CartItemDto[];

  @IsOptional()
  @ToUpperTrim()
  @IsString()
  @Length(0, 30)
  couponCode?: string;
}

export class QuoteLineDto {
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  image: string | null;
  @ApiProperty({ description: 'Rupees, price per unit after automatic discounts' })
  unitPrice: number;
  listPrice: number;
  quantity: number;
  lineTotal: number;
  available: number;
  customization: Record<string, string>;
}

export class QuoteIssueDto {
  productId: string;
  variantId?: string;
  @ApiProperty({ example: 'OUT_OF_STOCK' })
  code: string;
  message: string;
}

export class AppliedCouponDto {
  code: string;
  title: string;
  percent: number;
}

export class QuoteDto {
  lines: QuoteLineDto[];
  issues: QuoteIssueDto[];
  subtotal: number;
  couponDiscount: number;
  coupon: AppliedCouponDto | null;
  couponError: string | null;
  shipping: number;
  total: number;
  freeShippingThreshold: number;
  amountToFreeShipping: number;
  currency: string;
}
