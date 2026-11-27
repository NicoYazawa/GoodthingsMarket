import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('analytics events', () => {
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

  beforeEach(async () => {
    await resetDb(prisma);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  async function userToken(email = 'a@b.com'): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email, password: 'longenough1', name: 'U' });
    return res.body.accessToken as string;
  }

  const auth = (r: request.Test, token: string) => r.set('Authorization', `Bearer ${token}`);

  it('登录用户打点：201 + 落库带 userId（忽略 body 自报 userId）', async () => {
    const token = await userToken();
    const res = await auth(request(app.getHttpServer()).post('/api/events/track'), token).send({
      type: 'SEARCH',
      source: 'STANDARD',
      query: '蓝牙耳机',
      userId: 'spoofed-id',
      metadata: { resultCount: 3 },
    });
    expect(res.status).toBe(201);
    const event = await prisma.analyticsEvent.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(event.type).toBe('SEARCH');
    expect(event.source).toBe('STANDARD');
    expect(event.query).toBe('蓝牙耳机');
    expect(event.userId).not.toBe('spoofed-id');
    expect(event.userId).not.toBeNull();
    expect(event.metadata).toMatchObject({ resultCount: 3 });
  });

  it('公开打点（游客）：userId 为 null', async () => {
    const res = await request(app.getHttpServer()).post('/api/events/track-public').send({
      type: 'PRODUCT_VIEW',
      source: 'DIRECT',
      productId: 'p1',
    });
    expect(res.status).toBe(201);
    const event = await prisma.analyticsEvent.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(event.userId).toBeNull();
    expect(event.productId).toBe('p1');
  });

  it('语义校验：SEARCH 缺 query / PRODUCT_VIEW 缺 productId → 400 VALIDATION_FAILED', async () => {
    const token = await userToken();
    const missingQuery = await auth(request(app.getHttpServer()).post('/api/events/track'), token).send({
      type: 'SEARCH',
      source: 'STANDARD',
    });
    expect(missingQuery.status).toBe(400);
    expect(missingQuery.body.code).toBe('VALIDATION_FAILED');

    const missingProduct = await request(app.getHttpServer()).post('/api/events/track-public').send({
      type: 'PRODUCT_VIEW',
      source: 'DIRECT',
    });
    expect(missingProduct.status).toBe(400);
    expect(missingProduct.body.code).toBe('VALIDATION_FAILED');
  });

  it('公开端点拒绝 AI_QUERY；搜索词入库前打码', async () => {
    const denied = await request(app.getHttpServer()).post('/api/events/track-public').send({
      type: 'AI_QUERY',
      source: 'AI_ASSISTANT',
      query: 'x',
    });
    expect(denied.status).toBe(400);
    expect(denied.body.code).toBe('VALIDATION_FAILED');

    const res = await request(app.getHttpServer()).post('/api/events/track-public').send({
      type: 'SEARCH',
      source: 'STANDARD',
      query: '联系 13800138000',
    });
    expect(res.status).toBe(201);
    const event = await prisma.analyticsEvent.findUniqueOrThrow({ where: { id: res.body.id } });
    expect(event.query).toBe('联系 [phone]');
  });

  it('metadata 过大 → 400（防大 payload 滥用）', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/events/track-public')
      .send({ type: 'SEARCH', source: 'STANDARD', query: 'x', metadata: { payload: 'a'.repeat(3_000) } });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('非法 type/source → 400', async () => {
    const badType = await request(app.getHttpServer())
      .post('/api/events/track-public')
      .send({ type: 'HACK', source: 'STANDARD', query: 'x' });
    expect(badType.status).toBe(400);
    const badSource = await request(app.getHttpServer())
      .post('/api/events/track-public')
      .send({ type: 'SEARCH', source: 'OTHER', query: 'x' });
    expect(badSource.status).toBe(400);
  });
});
