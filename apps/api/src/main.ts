import { Logger, ValidationPipe, VersioningType } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { assertProductionConfig } from './common/production-check';
import { redisUrl } from './common/redis';
import { RedisIoAdapter } from './common/redis-io-adapter';
import { ErrorCaptureFilter, ErrorsService } from './modules/errors/errors.module';

export async function createApp() {
  // In production, refuse to start with missing secrets or simulated payments.
  assertProductionConfig(process.env, new Logger('Settings'));
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  // How many proxies sit in front of the API (the website's own proxy counts as one; add one per load balancer or HTTPS proxy).
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  const origins = (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',').map((s) => s.trim());
  app.enableCors({ origin: origins, credentials: true });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  app.enableShutdownHooks();
  // Several API servers: live updates reach people connected to any of them.
  const redis = redisUrl();
  if (redis) { const io = new RedisIoAdapter(app, redis); io.connect(); app.useWebSocketAdapter(io); }
  // Unexpected server errors are recorded in Administration → Errors.
  app.useGlobalFilters(new ErrorCaptureFilter(app.get(HttpAdapterHost).httpAdapter, app.get(ErrorsService)));

  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder().setTitle('UNRET API').setDescription('Services marketplace API').setVersion('1.0').addBearerAuth().build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
  }
  return app;
}

async function bootstrap() {
  const app = await createApp();
  // Errors outside a request (background jobs, timers) are recorded too, instead of being lost in the logs.
  const errors = app.get(ErrorsService);
  process.on('unhandledRejection', (reason) => {
    const e = reason instanceof Error ? reason : new Error(String(reason));
    Logger.error(e.message, e.stack, 'UnhandledRejection');
    void errors.capture({ source: 'api', name: e.name, message: e.message, stack: e.stack, where: 'background', platform: 'server', release: process.env.APP_VERSION ?? null });
  });
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  Logger.log(`UNRET API on http://localhost:${port}/api/v1 — docs at /api/docs`, 'Bootstrap');
}

if (require.main === module) bootstrap();
