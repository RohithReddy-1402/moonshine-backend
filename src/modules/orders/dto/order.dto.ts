import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrderStatus, PaymentMethod, PaymentStatus, PreferredContact } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';
import { ToLowerTrim, ToUpperTrim, Trim } from '../../../common/utils/transform.util';
import { CartItemDto } from '../../checkout/dto/checkout.dto';

export class CreateOrderDto {
  @Trim()
  @IsString()
  @Length(2, 100)
  customerName: string;

  @ApiProperty({ example: '9876543210' })
  @Matches(/^(\+?91[\s-]?)?[6-9]\d{9}$/, { message: 'phone must be a valid 10-digit Indian mobile number' })
  phone: string;

  @ToLowerTrim()
  @IsEmail()
  email: string;

  @IsOptional()
  @Trim()
  @Matches(/^@?[A-Za-z0-9._]{1,30}$/, { message: 'instagramUsername is not valid' })
  instagramUsername?: string;

  @Trim()
  @IsString()
  @Length(5, 300)
  deliveryAddress: string;

  @Trim()
  @IsString()
  @Length(2, 100)
  city: string;

  @Trim()
  @IsString()
  @Length(2, 100)
  state: string;

  @Matches(/^\d{6}$/, { message: 'pincode must be a 6-digit PIN code' })
  pincode: string;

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

  @ApiProperty({ enum: PaymentMethod, description: 'RAZORPAY to pay online now, PAY_LATER to be contacted by the shop' })
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @ApiPropertyOptional({ enum: PreferredContact })
  @IsOptional()
  @IsEnum(PreferredContact)
  preferredContact?: PreferredContact;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 500)
  customerNotes?: string;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 300)
  giftMessage?: string;
}

export class OrderItemDto {
  productId: string | null;
  variantId: string | null;
  productName: string;
  productImage: string | null;
  variantName: string | null;
  price: number;
  listPrice: number;
  quantity: number;
  lineTotal: number;
  customizationDetails: Record<string, string>;
}

export class OrderEventDto {
  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus;
  note: string | null;
  timestamp: Date;
}

export class OrderDto {
  @ApiProperty({ example: 'ORD-2026-00001' })
  id: string;
  customerName: string;
  phone: string;
  email: string;
  instagramUsername: string | null;
  deliveryAddress: string;
  city: string;
  state: string;
  pincode: string;
  items: OrderItemDto[];
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  totalAmount: number;
  couponCode: string | null;
  customerNotes: string | null;
  giftMessage: string | null;
  @ApiProperty({ enum: PreferredContact })
  preferredContact: PreferredContact;
  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus;
  @ApiProperty({ enum: PaymentMethod })
  paymentMethod: PaymentMethod;
  @ApiProperty({ enum: PaymentStatus })
  paymentStatus: PaymentStatus;
  statusHistory: OrderEventDto[];
  createdAt: Date;
  updatedAt: Date;
}

export class PaymentRecordDto {
  id: string;
  provider: string;
  providerOrderId: string;
  providerPaymentId: string | null;
  amount: number;
  @ApiProperty({ enum: PaymentStatus })
  status: PaymentStatus;
  simulated: boolean;
  createdAt: Date;
}

export class AdminOrderDto extends OrderDto {
  customerId: string | null;
  internalNotes: string | null;
  stockReleased: boolean;
  expiresAt: Date | null;
  payments: PaymentRecordDto[];
}

export class CheckoutPaymentDto {
  @ApiProperty({ example: 'razorpay' })
  provider: 'razorpay';
  keyId: string;
  razorpayOrderId: string;
  @ApiProperty({ description: 'Paise, pass straight to Razorpay Checkout' })
  amount: number;
  currency: string;
  simulated: boolean;
  expiresAt: Date | null;
}

export class CreateOrderResponseDto {
  order: OrderDto;
  payment: CheckoutPaymentDto | null;
  message: string;
}

export class TrackOrderQueryDto {
  @ApiProperty({ example: 'ORD-2026-00001' })
  @ToUpperTrim()
  @IsString()
  @Length(3, 40)
  orderId: string;

  @ApiProperty({ description: 'Phone or email used for the order' })
  @Trim()
  @IsString()
  @Length(4, 120)
  contact: string;
}

export class TrackedOrderDto {
  id: string;
  customerName: string;
  maskedPhone: string;
  maskedEmail: string;
  city: string;
  state: string;
  pincode: string;
  items: OrderItemDto[];
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  totalAmount: number;
  @ApiProperty({ enum: OrderStatus })
  status: OrderStatus;
  @ApiProperty({ enum: PaymentStatus })
  paymentStatus: PaymentStatus;
  @ApiProperty({ enum: PaymentMethod })
  paymentMethod: PaymentMethod;
  @ApiProperty({ enum: PreferredContact })
  preferredContact: PreferredContact;
  statusHistory: OrderEventDto[];
  createdAt: Date;
  updatedAt: Date;
}

export class AdminOrderQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @ApiPropertyOptional({ enum: PaymentStatus })
  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional({ enum: PaymentMethod })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({ description: 'Order id, name, phone, email or Instagram' })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 100)
  search?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

export class UpdateOrderDto {
  @ApiPropertyOptional({ enum: OrderStatus })
  @IsOptional()
  @IsEnum(OrderStatus)
  status?: OrderStatus;

  @ApiPropertyOptional({ description: 'Shown to the customer on the timeline and in the email' })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 200)
  statusNote?: string;

  @ApiPropertyOptional({ description: 'Admin-only notes, never shown to the customer' })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(0, 2000)
  internalNotes?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  notifyCustomer?: boolean;
}
