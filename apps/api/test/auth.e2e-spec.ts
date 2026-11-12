import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { ErrorCodes } from '@gm/shared';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('auth endpoints', () => {
  let app: INestApplication;
  const prisma: PrismaClient = createTestPrisma();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationExceptionFactory }));
    app.useGlobalFilters(new ErrorEnvelopeFilter());
    await app.init();
  });
  beforeEach(() => resetDb(prisma));
  afterAll(async () => { await app.close(); await prisma.$disconnect(); });

  const agent = () => request.agent(app.getHttpServer());
  const register = (a: ReturnType<typeof agent>) =>
    a.post('/api/auth/sign-up').send({ email: 'a@b.com', password: 'longenough1', name: 'A' });

  it('sign-up → 201 + Set-Cookie gm_rt，响应体不含 refreshToken', async () => {
    const a = agent();
    const res = await register(a);
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('a@b.com');
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeUndefined();
    const cookie = res.headers['set-cookie'].find((c: string) => c.startsWith('gm_rt='));
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Path=/api/auth');
    expect(cookie).toContain('SameSite=Lax');
  });

  it('sign-in 正确密码 → 200 + Set-Cookie gm_rt，响应体不含 refreshToken', async () => {
    const a = agent();
    await register(a);
    const res = await a.post('/api/auth/sign-in').send({ email: 'a@b.com', password: 'longenough1' });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('a@b.com');
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeUndefined();
    expect(res.headers['set-cookie'].join(';')).toContain('gm_rt=');
  });

  it('sign-up 校验失败 → 400 VALIDATION_FAILED 信封', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email: 'bad', password: 'x', name: '' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(ErrorCodes.VALIDATION_FAILED);
  });

  it('me：无 token 401；带 Bearer 200', async () => {
    const a = agent();
    const { body } = await register(a);
    const denied = await request(app.getHttpServer()).get('/api/auth/me');
    expect(denied.status).toBe(401);
    expect(denied.body.code).toBe(ErrorCodes.AUTH_UNAUTHENTICATED);
    const ok = await request(app.getHttpServer()).get('/api/auth/me').set('Authorization', `Bearer ${body.accessToken}`);
    expect(ok.status).toBe(200);
    expect(ok.body.id).toBe(body.user.id);
  });

  it('sign-in 错密码 → 401 AUTH_INVALID_CREDENTIALS', async () => {
    const a = agent();
    await register(a);
    const res = await a.post('/api/auth/sign-in').send({ email: 'a@b.com', password: 'wrongpass1' });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe(ErrorCodes.AUTH_INVALID_CREDENTIALS);
  });

  it('cookie 自动续期：refresh 轮换 gm_rt', async () => {
    const a = agent();
    await register(a);
    const res = await a.post('/api/auth/refresh');
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.headers['set-cookie'].join(';')).toContain('gm_rt=');
  });

  it('sign-out 清 cookie，再 refresh → 401', async () => {
    const a = agent();
    await register(a);
    const out = await a.post('/api/auth/sign-out');
    expect(out.status).toBe(204);
    const cleared = out.headers['set-cookie'].join(';');
    expect(cleared).toContain('gm_rt=');
    expect(cleared).toContain('1970'); // 过期时间戳 = 清除
    const res = await a.post('/api/auth/refresh');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe(ErrorCodes.AUTH_REFRESH_INVALID);
  });
});
