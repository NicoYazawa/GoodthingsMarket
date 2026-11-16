import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { LLM_CLIENT, type LlmClient } from '../src/assistant/llm.client.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('assistant', () => {
  let app: INestApplication;
  const prisma: PrismaClient = createTestPrisma();
  const fake: { complete: ReturnType<typeof vi.fn> } = { complete: vi.fn() };

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(LLM_CLIENT)
      .useValue(fake as unknown as LlmClient)
      .compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationExceptionFactory }));
    app.useGlobalFilters(new ErrorEnvelopeFilter());
    await app.init();
  });

  beforeEach(async () => {
    fake.complete.mockReset();
    await resetDb(prisma);
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '数码', en: 'Digital' }, sort: 0 } });
    await prisma.product.create({
      data: {
        id: 'p2', categoryId: 'c1', status: 'ON_SALE',
        nameI18n: { zh: '蓝牙耳机', en: 'Bluetooth Earbuds' }, descriptionI18n: { zh: '通勤降噪', en: 'noise cancelling' },
        images: { create: [{ id: 'img1', url: 'https://example.com/e.jpg', sort: 0 }] },
        skus: { create: [{ id: 'sku-1', specName: '标准版', price: 199, stock: 5, skuCode: 'BT-1' }] },
      },
    });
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

  it('工具调用路径：LLM 先调 searchProducts 再返回 JSON 推荐（fallback=false，记录 AI_QUERY 事件）', async () => {
    fake.complete
      .mockResolvedValueOnce({ content: null, toolCalls: [{ name: 'searchProducts', arguments: JSON.stringify({ keywords: '蓝牙耳机', maxPrice: 200 }) }] })
      .mockResolvedValueOnce({
        content: JSON.stringify({ reply: '为你找到 1 款通勤耳机', recommendations: [{ productId: 'p2', reason: '200 元以内、适合通勤' }] }),
        toolCalls: [],
      });
    const token = await userToken();
    const res = await auth(request(app.getHttpServer()).post('/api/assistant/chat'), token).send({ message: '200元以内适合通勤的蓝牙耳机' });
    expect(res.status).toBe(200);
    expect(res.body.fallback).toBe(false);
    expect(res.body.query).toBe('蓝牙耳机');
    expect(res.body.products).toHaveLength(1);
    expect(res.body.products[0]).toMatchObject({ productId: 'p2', price: 199, link: '/products/p2', reason: '200 元以内、适合通勤' });

    const event = await prisma.analyticsEvent.findFirstOrThrow({ where: { type: 'AI_QUERY' } });
    expect(event.userId).not.toBeNull();
    expect(event.metadata).toMatchObject({ resultCount: 1, fallback: false });
  });

  it('降级：LLM 失败 → 关键词搜索 + 明示提示 + fallback 事件', async () => {
    fake.complete.mockRejectedValue(new Error('LLM down'));
    const token = await userToken();
    const res = await auth(request(app.getHttpServer()).post('/api/assistant/chat'), token).send({ message: '200元以内蓝牙耳机' });
    expect(res.status).toBe(200);
    expect(res.body.fallback).toBe(true);
    expect(res.body.reply).toContain('AI 暂不可用');
    expect(res.body.products[0].productId).toBe('p2');
    const event = await prisma.analyticsEvent.findFirstOrThrow({ where: { type: 'AI_QUERY' } });
    expect(event.metadata).toMatchObject({ fallback: true });
  });

  it('降级：解析预算（预算200 / N元以内）并按价格过滤，排除超预算商品', async () => {
    await prisma.product.create({
      data: {
        id: 'p-expensive', categoryId: 'c1', status: 'ON_SALE',
        nameI18n: { zh: '高端蓝牙耳机', en: 'Premium Earbuds' }, descriptionI18n: { zh: '旗舰', en: 'flagship' },
        skus: { create: [{ id: 'sku-expensive', specName: '旗舰版', price: 999, stock: 5, skuCode: 'BT-9' }] },
      },
    });
    fake.complete.mockRejectedValue(new Error('LLM down'));
    const token = await userToken();
    for (const message of ['预算200的蓝牙耳机', '200元以内的蓝牙耳机']) {
      const res = await auth(request(app.getHttpServer()).post('/api/assistant/chat'), token).send({ message });
      expect(res.status).toBe(200);
      expect(res.body.fallback).toBe(true);
      expect(res.body.products.map((item: { productId: string }) => item.productId)).toContain('p2');
      expect(res.body.products.map((item: { productId: string }) => item.productId)).not.toContain('p-expensive');
    }
  });

  it('未登录 401；消息超长 400', async () => {
    const anonymous = await request(app.getHttpServer()).post('/api/assistant/chat').send({ message: 'hi' });
    expect(anonymous.status).toBe(401);
    const token = await userToken();
    const tooLong = await auth(request(app.getHttpServer()).post('/api/assistant/chat'), token).send({ message: 'x'.repeat(501) });
    expect(tooLong.status).toBe(400);
  });

  it('限流：同一用户每分钟第 11 次 → 429 ASSISTANT_RATE_LIMITED', async () => {
    fake.complete.mockResolvedValue({ content: JSON.stringify({ reply: 'x', recommendations: [] }), toolCalls: [] });
    const token = await userToken();
    for (let index = 0; index < 10; index += 1) {
      const res = await auth(request(app.getHttpServer()).post('/api/assistant/chat'), token).send({ message: '蓝牙耳机' });
      expect(res.status).toBe(200);
    }
    const blocked = await auth(request(app.getHttpServer()).post('/api/assistant/chat'), token).send({ message: '蓝牙耳机' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.code).toBe('ASSISTANT_RATE_LIMITED');
  });
});
