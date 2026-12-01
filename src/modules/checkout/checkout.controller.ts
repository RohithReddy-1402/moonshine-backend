import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiEnvelope } from '../../common/decorators/api-envelope.decorator';
import { Public } from '../../common/decorators/auth.decorators';
import { CheckoutService } from './checkout.service';
import { QuoteDto, QuoteRequestDto } from './dto/checkout.dto';

@ApiTags('Checkout')
@Controller('checkout')
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Public()
  @Post('quote')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @ApiOperation({ summary: 'Price a cart on the server: lines, coupon, shipping, stock issues' })
  @ApiEnvelope(QuoteDto)
  quote(@Body() dto: QuoteRequestDto): Promise<QuoteDto> {
    return this.checkout.quote(dto.items, dto.couponCode);
  }
}
