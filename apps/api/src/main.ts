import './load-env.js';
import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module.js';
import { ErrorEnvelopeFilter } from './common/error-envelope.filter.js';
import { validationExceptionFactory } from './common/validation.js';
import { env } from './env.js';
import { resolveCorsOrigins } from './config/cors.js';

async function bootstrap() {
  // rawBody: true —— Stripe webhook 验签需要请求原始字节（req.rawBody）
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.setGlobalPrefix('api');
  // 埋点/助手等公开端点限制请求体，防大 payload 滥用
  (app as NestExpressApplication).useBodyParser('json', { limit: '8kb' });
  app.use(cookieParser());
  app.enableCors({
    origin: resolveCorsOrigins(),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationExceptionFactory }));
  app.useGlobalFilters(new ErrorEnvelopeFilter());
  await app.listen(Number(env('PORT', '3000')));
}
bootstrap();
