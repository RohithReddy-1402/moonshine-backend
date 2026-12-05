import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { AppConfig } from './config/app-config.service';
import { LOCAL_UPLOAD_DIR } from './infrastructure/storage/storage.service';
import { setupSwagger } from './swagger';

export function configureApp(app: NestExpressApplication): void {
  const config = app.get(AppConfig);
  app.useLogger(app.get(Logger));
  app.set('trust proxy', config.get('TRUST_PROXY'));
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
        },
      },
    }),
  );
  app.use(cookieParser());
  app.useBodyParser('json', { limit: '1mb' });
  app.useBodyParser('urlencoded', { limit: '1mb', extended: true });

  const configured = config.get('CORS_ORIGINS');
  // The storefront's own origin (and its www/apex twin) must always be allowed, even if CORS_ORIGINS omits it.
  const storefront = new URL(config.get('STOREFRONT_URL'));
  const twin = storefront.hostname.startsWith('www.') ? storefront.hostname.slice(4) : `www.${storefront.hostname}`;
  const origins = [...new Set([...configured, storefront.origin, `${storefront.protocol}//${twin}${storefront.port ? `:${storefront.port}` : ''}`])];
  app.enableCors({
    origin: configured.length || config.isProduction ? origins : true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
    maxAge: 600,
  });

  app.setGlobalPrefix(config.get('API_PREFIX'), {
    exclude: [
      { path: 'health/live', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
      { path: 'metrics', method: RequestMethod.GET },
    ],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      stopAtFirstError: false,
    }),
  );

  if (config.get('STORAGE_DRIVER') === 'local') {
    app.useStaticAssets(LOCAL_UPLOAD_DIR, { prefix: '/uploads', maxAge: '30d', index: false, dotfiles: 'deny' });
  }

  setupSwagger(app, config);
  app.enableShutdownHooks();
}
