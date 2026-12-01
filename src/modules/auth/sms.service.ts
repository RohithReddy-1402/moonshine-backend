import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AppException } from '../../common/exceptions/app.exception';
import { ErrorCode } from '../../common/exceptions/error-codes';
import { AppConfig } from '../../config/app-config.service';

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly config: AppConfig) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    if (this.config.isProduction) {
      throw new AppException(
        ErrorCode.SERVICE_UNAVAILABLE,
        'Phone login is not available yet. Please sign in with your email.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    this.logger.warn(`SMS driver not configured; OTP ${code} for ${phone} logged instead of sent`);
  }
}
