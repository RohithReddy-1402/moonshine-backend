import { Body, Controller, Headers, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { Public } from '../../common/decorators/auth.decorators';
import { AppRequest } from '../../common/types/request';
import { VerifyPaymentDto, VerifyPaymentResponseDto } from './dto/payment.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Payments')
@Controller('payments/razorpay')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Public()
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 600_000 } })
  @ApiOperation({ summary: 'Verify the Razorpay Checkout signature and confirm the order' })
  @ApiEnvelope(VerifyPaymentResponseDto)
  verify(@Body() dto: VerifyPaymentDto): Promise<VerifyPaymentResponseDto> {
    return this.payments.verify(dto);
  }

  @Public()
  @SkipThrottle()
  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Razorpay webhook (HMAC signed, idempotent)' })
  @ApiExcludeEndpoint(process.env.NODE_ENV === 'production')
  webhook(
    @Req() req: AppRequest,
    @Headers('x-razorpay-signature') signature?: string,
    @Headers('x-razorpay-event-id') eventId?: string,
  ): Promise<{ received: boolean; duplicate?: boolean }> {
    return this.payments.handleWebhook(req.rawBody, signature, eventId);
  }
}
