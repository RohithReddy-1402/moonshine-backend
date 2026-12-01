import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { DynamicModule, Module, RequestMethod } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { randomUUID } from 'crypto';
import { IncomingMessage, ServerResponse } from 'http';
import Redis from 'ioredis';
import { LoggerModule } from 'nestjs-pino';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AuthGuard } from './common/guards/auth.guard';
import { HttpMetricsInterceptor } from './common/interceptors/http-metrics.interceptor';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor';
import { AppConfig } from './config/app-config.service';
import { AppConfigModule } from './config/config.module';
import { AuditModule } from './infrastructure/audit/audit.module';
import { MailModule } from './infrastructure/mail/mail.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RazorpayModule } from './infrastructure/razorpay/razorpay.module';
import { REDIS, RedisModule } from './infrastructure/redis/redis.module';
import { StorageModule } from './infrastructure/storage/storage.module';
import { AdminUsersModule } from './modules/admin-users/admin-users.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthModule } from './modules/auth/auth.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { CheckoutModule } from './modules/checkout/checkout.module';
import { ContactModule } from './modules/contact/contact.module';
import { CustomersModule } from './modules/customers/customers.module';
import { DiscountsModule } from './modules/discounts/discounts.module';
import { HealthModule } from './modules/health/health.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { ProductsModule } from './modules/products/products.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { SettingsModule } from './modules/settings/settings.module';
import { UploadsModule } from './modules/uploads/uploads.module';

export type AppRole = 'api' | 'worker' | 'all';

const infrastructure = [AppConfigModule, PrismaModule, RedisModule, QueueModule, MailModule, StorageModule, RazorpayModule, AuditModule];

const logger = LoggerModule.forRootAsync({
  inject: [AppConfig],
  useFactory: (config: AppConfig) => ({
    forRoutes: [{ path: '{*path}', method: RequestMethod.ALL }],
    pinoHttp: {
      level: config.get('LOG_LEVEL'),
      genReqId: (req: IncomingMessage, res: ServerResponse) => {
        const incoming = req.headers['x-request-id'];
        const id = typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
      customProps: (req: IncomingMessage & { user?: { sub: string; typ: string } }) => (req.user ? { userId: req.user.sub, userType: req.user.typ } : {}),
      autoLogging: { ignore: (req: IncomingMessage) => Boolean(req.url?.startsWith('/health') || req.url === '/metrics') },
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'res.headers["set-cookie"]',
          '*.password',
          '*.refreshToken',
          '*.accessToken',
          '*.code',
        ],
        censor: '[redacted]',
      },
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({ id: req.id, method: req.method, url: req.url }),
      },
      transport: config.isProduction || config.isTest ? undefined : { target: 'pino-pretty', options: { singleLine: true, translateTime: 'SYS:HH:MM:ss' } },
    },
  }),
});

@Module({})
export class AppModule {
  static forRole(role: AppRole = 'all'): DynamicModule {
    const workers = role !== 'api';
    const http = role !== 'worker';

    const shared = [NotificationsModule.register(workers), DiscountsModule.register(workers), OrdersModule.register(workers), SettingsModule, CheckoutModule];

    const httpModules = http
      ? [
          ThrottlerModule.forRootAsync({
            inject: [AppConfig, REDIS],
            useFactory: (config: AppConfig, redis: Redis) => ({
              throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
              storage: new ThrottlerStorageRedisService(redis),
              skipIf: () => config.isTest,
            }),
          }),
          AuthModule,
          CustomersModule,
          CategoriesModule,
          ProductsModule,
          PaymentsModule,
          ReviewsModule,
          ContactModule,
          UploadsModule,
          AnalyticsModule,
          AdminUsersModule,
          HealthModule,
        ]
      : [];

    const httpProviders = http
      ? [
          { provide: APP_GUARD, useClass: ThrottlerGuard },
          { provide: APP_GUARD, useClass: AuthGuard },
          { provide: APP_INTERCEPTOR, useClass: HttpMetricsInterceptor },
          { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
          { provide: APP_FILTER, useClass: AllExceptionsFilter },
        ]
      : [];

    return {
      module: AppModule,
      imports: [...infrastructure, logger, ...shared, ...httpModules],
      providers: httpProviders,
    };
  }
}
