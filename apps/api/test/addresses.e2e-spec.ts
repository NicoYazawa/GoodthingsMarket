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

describe('addresses', () => {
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

  async function userToken(email: string): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email, password: 'longenough1', name: 'U' });
    return res.body.accessToken as string;
  }
  const auth = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);
  const addr = { receiverName: '张三', phone: '13800138000', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号' };

  it('游客 401；登录后 CRUD 全链路', async () => {
    expect((await request(app.getHttpServer()).get('/api/addresses')).status).toBe(401);
    const token = await userToken('a@b.com');

    const created = await auth(request(app.getHttpServer()).post('/api/addresses'), token).send({ ...addr, isDefault: true });
    expect(created.status).toBe(201);
    expect(created.body.isDefault).toBe(true);

    const second = await auth(request(app.getHttpServer()).post('/api/addresses'), token)
      .send({ ...addr, receiverName: '李四', isDefault: true });
    expect(second.status).toBe(201);
    // 默认地址唯一
    const list = await auth(request(app.getHttpServer()).get('/api/addresses'), token);
    expect(list.body.filter((a: { isDefault: boolean }) => a.isDefault)).toHaveLength(1);
    expect(list.body.find((a: { isDefault: boolean }) => a.isDefault).receiverName).toBe('李四');

    const patched = await auth(request(app.getHttpServer()).patch(`/api/addresses/${created.body.id}`), token)
      .send({ phone: '13900139000' });
    expect(patched.status).toBe(200);
    expect(patched.body.phone).toBe('13900139000');

    const removed = await auth(request(app.getHttpServer()).delete(`/api/addresses/${created.body.id}`), token);
    expect(removed.status).toBe(204);
    expect((await auth(request(app.getHttpServer()).get('/api/addresses'), token)).body).toHaveLength(1);
  });

  it('他人地址 404；空 PATCH 400', async () => {
    const t1 = await userToken('a@b.com');
    const t2 = await userToken('b@b.com');
    const created = await auth(request(app.getHttpServer()).post('/api/addresses'), t1).send(addr);
    expect((await auth(request(app.getHttpServer()).patch(`/api/addresses/${created.body.id}`), t2).send({ phone: '13900139000' })).status).toBe(404);
    expect((await auth(request(app.getHttpServer()).delete(`/api/addresses/${created.body.id}`), t2)).status).toBe(404);
    const empty = await auth(request(app.getHttpServer()).patch(`/api/addresses/${created.body.id}`), t1).send({});
    expect(empty.status).toBe(400);
    expect(empty.body.code).toBe(ErrorCodes.VALIDATION_FAILED);
  });
});
