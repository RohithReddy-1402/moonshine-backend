import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { ErrorCode } from '../../common/exceptions/error-codes';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RazorpayService } from '../../infrastructure/razorpay/razorpay.service';
import { OrdersService } from '../orders/orders.service';
import { VerifyPaymentDto, VerifyPaymentResponseDto } from './dto/payment.dto';

interface RazorpayEntity {
  id?: string;
  order_id?: string;
  payment_id?: string;
  amount?: number;
  error_description?: string;
  notes?: Record<string, string>;
}

interface RazorpayWebhook {
  event: string;
  payload?: { payment?: { entity?: RazorpayEntity }; refund?: { entity?: RazorpayEntity } };
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly razorpay: RazorpayService,
    private readonly orders: OrdersService,
  ) {}

  async verify(dto: VerifyPaymentDto): Promise<VerifyPaymentResponseDto> {
    const payment = await this.prisma.payment.findUnique({ where: { providerOrderId: dto.razorpay_order_id } });
    if (!payment || payment.orderId !== dto.orderId) {
      throw new AppException(ErrorCode.PAYMENT_VERIFICATION_FAILED, 'This payment does not belong to the order.', HttpStatus.BAD_REQUEST);
    }
    if (!this.razorpay.verifyCheckoutSignature(dto.razorpay_order_id, dto.razorpay_payment_id, dto.razorpay_signature)) {
      this.logger.warn({ orderId: dto.orderId, providerOrderId: dto.razorpay_order_id }, 'Razorpay signature mismatch');
      throw new AppException(ErrorCode.PAYMENT_VERIFICATION_FAILED, 'Payment verification failed. If money was deducted, contact us with your order ID.', HttpStatus.BAD_REQUEST);
    }
    const result = await this.orders.markPaid(dto.razorpay_order_id, dto.razorpay_payment_id, { type: 'customer' });
    return {
      verified: true,
      orderId: result.orderId,
      paymentId: dto.razorpay_payment_id,
      alreadyProcessed: result.alreadyProcessed,
      message: 'Payment verified. Your order is confirmed!',
    };
  }

  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined, eventId: string | undefined): Promise<{ received: boolean; duplicate?: boolean }> {
    if (!rawBody || !this.razorpay.verifyWebhookSignature(rawBody, signature)) {
      throw new AppException(ErrorCode.UNAUTHORIZED, 'Invalid webhook signature.', HttpStatus.UNAUTHORIZED);
    }
    const event = JSON.parse(rawBody.toString('utf8')) as RazorpayWebhook;
    const id = eventId ?? `${event.event}:${event.payload?.payment?.entity?.id ?? event.payload?.refund?.entity?.id ?? Date.now()}`;

    try {
      await this.prisma.webhookEvent.create({
        data: { provider: 'razorpay', eventId: id, type: event.event, payload: event as unknown as Prisma.InputJsonValue },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return { received: true, duplicate: true };
      throw err;
    }

    const payment = event.payload?.payment?.entity;
    const refund = event.payload?.refund?.entity;
    switch (event.event) {
      case 'payment.captured':
      case 'order.paid':
        if (payment?.order_id && payment.id) {
          await this.orders.markPaid(payment.order_id, payment.id, { type: 'razorpay' }).catch((err) => {
            if (err instanceof AppException && err.code === ErrorCode.NOT_FOUND) {
              this.logger.warn({ providerOrderId: payment.order_id }, 'Webhook for unknown Razorpay order');
              return;
            }
            throw err;
          });
        }
        break;
      case 'payment.failed':
        if (payment?.order_id) await this.orders.markPaymentFailed(payment.order_id, payment.error_description ?? 'Unknown reason');
        break;
      case 'refund.processed':
        if (refund?.payment_id) await this.orders.markRefunded(refund.payment_id, refund.amount ?? 0, refund.id ?? 'refund');
        break;
      default:
        this.logger.debug(`Ignoring Razorpay event ${event.event}`);
    }
    return { received: true };
  }
}
