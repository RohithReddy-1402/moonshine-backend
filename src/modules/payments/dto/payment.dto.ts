import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { ToUpperTrim } from '../../../common/utils/transform.util';

export class VerifyPaymentDto {
  @ApiProperty({ example: 'ORD-2026-00001' })
  @ToUpperTrim()
  @IsString()
  @Length(3, 40)
  orderId: string;

  @IsString()
  @Length(5, 100)
  razorpay_order_id: string;

  @IsString()
  @Length(5, 100)
  razorpay_payment_id: string;

  @IsString()
  @Length(5, 200)
  razorpay_signature: string;
}

export class VerifyPaymentResponseDto {
  verified: boolean;
  orderId: string;
  paymentId: string;
  alreadyProcessed: boolean;
  message: string;
}
