import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import basicAuth from 'express-basic-auth';
import { AppConfig } from './config/app-config.service';

export function buildOpenApi(app: INestApplication, config: AppConfig): OpenAPIObject {
  const builder = new DocumentBuilder()
    .setTitle('Moonshine API')
    .setDescription(
      [
        'Backend for The Little Cozy Moonshine storefront and admin panel.',
        '',
        'Every response is wrapped: `{ success: true, data, meta? }` or `{ success: false, error: { code, message, details? }, requestId }`.',
        'Amounts are in rupees unless a field says paise. Use **Authorize** with an admin or customer access token.',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addServer(config.get('PUBLIC_BASE_URL'))
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Admin access token' }, 'admin-jwt')
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'Customer access token' }, 'customer-jwt');
  return SwaggerModule.createDocument(app, builder.build(), { operationIdFactory: (controller, method) => `${controller.replace(/Controller$/, '')}_${method}` });
}

export function setupSwagger(app: INestApplication, config: AppConfig): void {
  if (!config.get('SWAGGER_ENABLED')) return;
  const user = config.get('SWAGGER_USER');
  const password = config.get('SWAGGER_PASSWORD');
  if (user && password) {
    app.use(['/docs', '/docs-json'], basicAuth({ challenge: true, users: { [user]: password } }));
  }
  SwaggerModule.setup('docs', app, () => buildOpenApi(app, config), {
    jsonDocumentUrl: 'docs-json',
    customSiteTitle: 'Moonshine API',
    swaggerOptions: { persistAuthorization: true, docExpansion: 'none', tagsSorter: 'alpha', operationsSorter: 'alpha' },
  });
}
