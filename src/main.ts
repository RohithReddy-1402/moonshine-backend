import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule, AppRole } from './app.module';
import { configureApp } from './app.setup';
import { AppConfig } from './config/app-config.service';

async function bootstrap(): Promise<void> {
  const role = (process.env.APP_ROLE ?? 'all') as AppRole;

  if (role === 'worker') {
    const ctx = await NestFactory.createApplicationContext(AppModule.forRole('worker'), { bufferLogs: true });
    ctx.useLogger(ctx.get(Logger));
    ctx.enableShutdownHooks();
    await ctx.init();
    ctx.get(Logger).log('Worker started');
    return;
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRole(role), { bufferLogs: true, rawBody: true });
  configureApp(app);
  const config = app.get(AppConfig);
  await app.listen(config.get('PORT'), '0.0.0.0');
  app.get(Logger).log(`API (${role}) listening on :${config.get('PORT')}  docs: ${config.get('PUBLIC_BASE_URL')}/docs`);
}

void bootstrap();
