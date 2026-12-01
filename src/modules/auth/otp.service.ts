import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { createHash, randomInt, timingSafeEqual } from 'crypto';
import Redis from 'ioredis';
import { AppException } from '../../common/exceptions/app.exception';
import { ErrorCode } from '../../common/exceptions/error-codes';
import { AppConfig } from '../../config/app-config.service';
import { REDIS } from '../../infrastructure/redis/redis.module';

const MAX_ATTEMPTS = 5;
const MAX_SENDS = 3;
const SEND_WINDOW_SECONDS = 900;

interface StoredOtp {
  hash: string;
  attempts: number;
}

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly config: AppConfig,
  ) {}

  async issue(channel: string, identifier: string): Promise<string> {
    const sendsKey = `otp:sends:${channel}:${identifier}`;
    const sends = await this.redis.incr(sendsKey);
    if (sends === 1) await this.redis.expire(sendsKey, SEND_WINDOW_SECONDS);
    if (sends > MAX_SENDS) {
      const ttl = await this.redis.ttl(sendsKey);
      throw new AppException(
        ErrorCode.RATE_LIMITED,
        `Too many codes requested. Try again in ${Math.ceil(Math.max(ttl, 60) / 60)} minutes.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const value: StoredOtp = { hash: this.hash(identifier, code), attempts: 0 };
    await this.redis.set(this.key(channel, identifier), JSON.stringify(value), 'EX', this.config.get('OTP_TTL_SECONDS'));
    if (!this.config.isProduction && this.config.get('OTP_DEV_LOG')) {
      this.logger.warn(`OTP for ${channel}:${identifier} is ${code}`);
    }
    return code;
  }

  async verify(channel: string, identifier: string, code: string): Promise<void> {
    const key = this.key(channel, identifier);
    const raw = await this.redis.get(key);
    if (!raw) {
      throw new AppException(ErrorCode.OTP_EXPIRED, 'This code has expired. Please request a new one.', HttpStatus.UNAUTHORIZED);
    }
    const stored = JSON.parse(raw) as StoredOtp;
    if (stored.attempts >= MAX_ATTEMPTS) {
      await this.redis.del(key);
      throw new AppException(ErrorCode.OTP_EXPIRED, 'Too many wrong attempts. Please request a new code.', HttpStatus.UNAUTHORIZED);
    }
    const expected = Buffer.from(stored.hash, 'hex');
    const given = Buffer.from(this.hash(identifier, code), 'hex');
    if (!timingSafeEqual(expected, given)) {
      stored.attempts += 1;
      const ttl = await this.redis.ttl(key);
      await this.redis.set(key, JSON.stringify(stored), 'EX', Math.max(ttl, 1));
      throw new AppException(ErrorCode.OTP_INVALID, 'Incorrect code. Please check and try again.', HttpStatus.UNAUTHORIZED);
    }
    await this.redis.del(key, `otp:sends:${channel}:${identifier}`);
  }

  private key(channel: string, identifier: string): string {
    return `otp:code:${channel}:${identifier}`;
  }

  private hash(identifier: string, code: string): string {
    return createHash('sha256').update(`${this.config.get('JWT_SECRET')}:${identifier}:${code}`).digest('hex');
  }
}
