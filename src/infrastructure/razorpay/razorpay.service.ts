import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { AppConfig } from '../../config/app-config.service';
import { AppException } from '../../common/exceptions/app.exception';
import { ErrorCode } from '../../common/exceptions/error-codes';

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
  simulated: boolean;
}

const SIMULATED_PREFIX = 'order_sim_';

@Injectable()
export class RazorpayService {
  private readonly logger = new Logger(RazorpayService.name);

  constructor(private readonly config: AppConfig) {}

  get keyId(): string {
    return this.config.get('RAZORPAY_KEY_ID') ?? 'rzp_test_simulated';
  }

  get live(): boolean {
    return this.config.razorpayLive;
  }

  async createOrder(amountPaise: number, receipt: string, notes: Record<string, string>): Promise<RazorpayOrder> {
    if (!this.live) {
      if (this.config.isProduction) {
        throw new AppException(ErrorCode.PAYMENT_PROVIDER_ERROR, 'Online payments are not configured.', HttpStatus.SERVICE_UNAVAILABLE);
      }
      return {
        id: `${SIMULATED_PREFIX}${Date.now()}${randomBytes(3).toString('hex')}`,
        amount: amountPaise,
        currency: 'INR',
        receipt,
        status: 'created',
        simulated: true,
      };
    }

    const auth = Buffer.from(`${this.config.get('RAZORPAY_KEY_ID')}:${this.config.get('RAZORPAY_KEY_SECRET')}`).toString('base64');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes }),
        signal: controller.signal,
      });
      const body = (await res.json()) as { id?: string; amount: number; currency: string; receipt: string; status: string; error?: { description?: string } };
      if (!res.ok || !body.id) {
        this.logger.error({ status: res.status, error: body.error }, 'Razorpay order creation failed');
        throw new AppException(ErrorCode.PAYMENT_PROVIDER_ERROR, 'Could not start the online payment. Please try again.', HttpStatus.BAD_GATEWAY);
      }
      return { id: body.id, amount: body.amount, currency: body.currency, receipt: body.receipt, status: body.status, simulated: false };
    } catch (err) {
      if (err instanceof AppException) throw err;
      this.logger.error({ err }, 'Razorpay request error');
      throw new AppException(ErrorCode.PAYMENT_PROVIDER_ERROR, 'Payment provider is unreachable. Please try again.', HttpStatus.BAD_GATEWAY);
    } finally {
      clearTimeout(timeout);
    }
  }

  isSimulatedOrder(providerOrderId: string): boolean {
    return providerOrderId.startsWith(SIMULATED_PREFIX);
  }

  verifyCheckoutSignature(providerOrderId: string, paymentId: string, signature: string): boolean {
    if (this.isSimulatedOrder(providerOrderId)) {
      return !this.config.isProduction;
    }
    const secret = this.config.get('RAZORPAY_KEY_SECRET');
    if (!secret) return false;
    const expected = createHmac('sha256', secret).update(`${providerOrderId}|${paymentId}`).digest('hex');
    return safeCompare(expected, signature);
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean {
    const secret = this.config.get('RAZORPAY_WEBHOOK_SECRET');
    if (!secret || !signature) return false;
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    return safeCompare(expected, signature);
  }
}

function safeCompare(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
