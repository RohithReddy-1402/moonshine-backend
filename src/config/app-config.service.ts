import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Env } from './env';

@Injectable()
export class AppConfig {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get<K extends keyof Env>(key: K): Env[K] {
    const value = this.config.get(key, { infer: true });
    return (value === '' ? undefined : value) as Env[K];
  }

  get isProduction(): boolean {
    return this.get('NODE_ENV') === 'production';
  }

  get isTest(): boolean {
    return this.get('NODE_ENV') === 'test';
  }

  get runsHttp(): boolean {
    return this.get('APP_ROLE') !== 'worker';
  }

  get runsWorkers(): boolean {
    return this.get('APP_ROLE') !== 'api';
  }

  get razorpayLive(): boolean {
    return Boolean(this.get('RAZORPAY_KEY_ID') && this.get('RAZORPAY_KEY_SECRET'));
  }
}
