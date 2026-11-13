import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter, codeForStatus } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { ErrorCodes } from '@gm/shared';
import './setup-env.js';

describe('error envelope status mapping', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationExceptionFactory }));
    app.useGlobalFilters(new ErrorEnvelopeFilter());
    await app.init();
  });
  afterAll(() => app.close());

  it('未知路由 → 404 NOT_FOUND（不再是 VALIDATION_FAILED）', async () => {
    const res = await request(app.getHttpServer()).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe(ErrorCodes.NOT_FOUND);
  });

  it('带 code 的业务异常仍原样透传', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-in').send({});
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(ErrorCodes.VALIDATION_FAILED); // schema 校验信封不受映射影响
  });
});

describe('codeForStatus 映射表（405 等分支 Express 路由层不可达，单测锁定）', () => {
  it('401/403/404/405/其余 4xx/5xx 各归其位', () => {
    expect(codeForStatus(401)).toBe(ErrorCodes.AUTH_UNAUTHENTICATED);
    expect(codeForStatus(403)).toBe(ErrorCodes.AUTH_FORBIDDEN);
    expect(codeForStatus(404)).toBe(ErrorCodes.NOT_FOUND);
    expect(codeForStatus(405)).toBe(ErrorCodes.METHOD_NOT_ALLOWED);
    expect(codeForStatus(422)).toBe(ErrorCodes.REQUEST_FAILED);
    expect(codeForStatus(500)).toBe(ErrorCodes.INTERNAL_ERROR);
  });
});
