import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { writeFileSync } from 'fs';
import { AppModule } from '../src/app.module';
import { AppConfig } from '../src/config/app-config.service';
import { buildOpenApi } from '../src/swagger';

async function main(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRole('api'), { logger: false, abortOnError: false });
  app.setGlobalPrefix(app.get(AppConfig).get('API_PREFIX'), { exclude: ['health/live', 'health/ready', 'metrics'] });
  const doc = buildOpenApi(app, app.get(AppConfig));
  writeFileSync('openapi.json', JSON.stringify(doc, null, 2));
  console.log(`openapi.json written (${Object.keys(doc.paths).length} paths)`);
  process.exit(0);
}

void main();
