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

describe('admin analytics', () => {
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

  async function adminToken(): Promise<string> {
    const token = await userToken('admin@b.com');
    await prisma.user.update({ where: { email: 'admin@b.com' }, data: { role: 'ADMIN' } });
    return token;
  }

  const auth = (r: request.Test, token: string) => r.set('Authorization', `Bearer ${token}`);

  async function seed(): Promise<void> {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 3600_000);
    const u1 = await prisma.user.create({ data: { email: 'u1@b.com', passwordHash: 'x', name: 'U1' } });
    const u2 = await prisma.user.create({ data: { email: 'u2@b.com', passwordHash: 'x', name: 'U2' } });
    const u3 = await prisma.user.create({ data: { email: 'u3@b.com', passwordHash: 'x', name: 'U3' } });
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    await prisma.product.create({
      data: {
        id: 'p1', categoryId: 'c1', status: 'ON_SALE',
        nameI18n: { zh: '云感四件套', en: 'Cloud Set' }, descriptionI18n: { zh: '亲肤', en: 'soft' },
        images: { create: [{ id: 'img1', url: 'https://example.com/1.jpg', sort: 0 }] },
        skus: { create: [{ id: 'sku-1', specName: '奶油白', price: 399, stock: 3, skuCode: 'BD-1' }] },
      },
    });
    await prisma.product.create({
      data: {
        id: 'p2', categoryId: 'c1', status: 'ON_SALE',
        nameI18n: { zh: '枕套', en: 'Pillow' }, descriptionI18n: { zh: 'd', en: 'd' },
        skus: { create: [{ id: 'sku-2', specName: '雾霾蓝', price: 100, stock: 50, skuCode: 'BD-2' }] },
      },
    });
    await prisma.order.create({
      data: {
        id: 'o1', orderNo: 'GM1', userId: u1.id, status: 'PAID', totalAmount: 399,
        addressSnapshot: {}, createdAt: now, paidAt: now,
        items: { create: [{ skuId: 'sku-1', productId: 'p1', productNameSnapshot: '云感四件套', skuSpecSnapshot: '奶油白', priceSnapshot: 399, quantity: 1 }] },
      },
    });
    await prisma.order.create({
      data: {
        id: 'o2', orderNo: 'GM2', userId: u1.id, status: 'PENDING_PAYMENT', totalAmount: 100,
        addressSnapshot: {}, createdAt: now, cancelDeadline: new Date(now.getTime() + 30 * 60_000),
        items: { create: [{ skuId: 'sku-2', productId: 'p2', productNameSnapshot: '枕套', skuSpecSnapshot: '雾霾蓝', priceSnapshot: 100, quantity: 1 }] },
      },
    });
    await prisma.order.create({
      data: {
        id: 'o3', orderNo: 'GM3', userId: u2.id, status: 'PAID', totalAmount: 200,
        addressSnapshot: {}, createdAt: yesterday, paidAt: yesterday,
        items: { create: [{ skuId: 'sku-2', productId: 'p2', productNameSnapshot: '枕套', skuSpecSnapshot: '雾霾蓝', priceSnapshot: 100, quantity: 1 }] },
      },
    });
    await prisma.payment.create({
      data: { orderId: 'o1', provider: 'ALIPAY', amount: 399, status: 'SUCCESS', externalTradeNo: 'trade-1', createdAt: now },
    });
    const events = [
      { type: 'SEARCH', source: 'STANDARD', query: '蓝牙耳机', metadata: { resultCount: 0 }, createdAt: now, userId: u1.id },
      { type: 'SEARCH', source: 'STANDARD', query: '蓝牙耳机', metadata: { resultCount: 2 }, createdAt: now, userId: u1.id },
      { type: 'AI_QUERY', source: 'AI_ASSISTANT', query: '通勤耳机', metadata: { resultCount: 2 }, createdAt: now, userId: u1.id },
      { type: 'PRODUCT_CLICK', source: 'AI_ASSISTANT', productId: 'p1', createdAt: now, userId: u1.id },
      { type: 'PRODUCT_VIEW', source: 'DIRECT', productId: 'p1', createdAt: now, userId: u1.id },
      { type: 'ADD_TO_CART', source: 'DIRECT', productId: 'p1', createdAt: now, userId: u1.id },
      { type: 'PRODUCT_VIEW', source: 'DIRECT', productId: 'p2', createdAt: now, userId: u3.id },
    ] as const;
    for (const event of events) {
      await prisma.analyticsEvent.create({ data: { ...event, metadata: event.metadata ?? {} } });
    }
  }

  it('看板聚合：KPI/趋势/渠道/搜索/商品/漏斗/用户（6 区块）', async () => {
    await seed();
    const admin = await adminToken();
    const res = await auth(request(app.getHttpServer()).get('/api/admin/analytics?days=7'), admin);
    expect(res.status).toBe(200);
    const body = res.body;

    expect(body.kpis).toMatchObject({ gmvToday: 399, ordersToday: 2, paidConversionToday: 50, aiQueriesToday: 1 });
    expect(body.kpis.totalUsers).toBe(4);
    expect(body.trend).toHaveLength(7);
    const todayKey = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
    const todayPoint = body.trend.find((point: { date: string }) => point.date === todayKey);
    // 销售趋势按支付日口径：今日仅 o1 支付
    expect(todayPoint).toMatchObject({ gmv: 399, orders: 1, aov: 399 });

    expect(body.categorySales[0]).toMatchObject({ name: '家居', value: 499 });
    expect(body.paymentChannels).toEqual([{ channel: 'ALIPAY', count: 1, amount: 399 }]);
    expect(body.search).toMatchObject({ standardCount: 2, aiCount: 1, aiClicks: 1 });
    expect(body.search.topQueries[0]).toEqual({ query: '蓝牙耳机', count: 2 });
    expect(body.search.zeroResultQueries).toContain('蓝牙耳机');
    expect(body.search.aiTopProducts[0]).toMatchObject({ productId: 'p1', value: 1 });

    expect(body.products.topSold[0]).toMatchObject({ productId: 'p1', name: '云感四件套', value: 1 });
    expect(body.products.lowStock.some((item: { skuId: string; stock: number }) => item.skuId === 'sku-1' && item.stock === 3)).toBe(true);
    expect(body.products.zeroSalesCount).toBe(0);

    // 漏斗为去重用户嵌套口径：u1/u2/u3 浏览，u1/u2 加购（下单用户并入），2 人下单，2 人支付
    expect(body.funnel).toEqual([
      { stage: 'PRODUCT_VIEW', count: 3 },
      { stage: 'ADD_TO_CART', count: 2 },
      { stage: 'ORDER_CREATED', count: 2 },
      { stage: 'PAID', count: 2 },
    ]);
    expect(body.users.registrations).toHaveLength(7);
    expect(body.users.newVsReturning).toEqual({ newUsers: 2, returningUsers: 0 });
    expect(body.users.repeatRate).toBe(50);
    expect(body.users.avgOrdersPerUser).toBe(1.5);
  });

  it('days=30 返回 30 个趋势点；days=14 → 400；空数据返回零值；CUSTOMER 403', async () => {
    const admin = await adminToken();

    const empty = await auth(request(app.getHttpServer()).get('/api/admin/analytics?days=7'), admin);
    expect(empty.status).toBe(200);
    expect(empty.body.kpis.gmvToday).toBe(0);
    expect(empty.body.trend).toHaveLength(7);
    expect(empty.body.search.topQueries).toEqual([]);
    expect(empty.body.products.lowStock).toEqual([]);
    expect(empty.body.funnel.every((stage: { count: number }) => stage.count === 0)).toBe(true);

    const month = await auth(request(app.getHttpServer()).get('/api/admin/analytics?days=30'), admin);
    expect(month.status).toBe(200);
    expect(month.body.days).toBe(30);
    expect(month.body.trend).toHaveLength(30);

    const invalid = await auth(request(app.getHttpServer()).get('/api/admin/analytics?days=14'), admin);
    expect(invalid.status).toBe(400);

    const customer = await userToken('c@b.com');
    const forbidden = await auth(request(app.getHttpServer()).get('/api/admin/analytics'), customer);
    expect(forbidden.status).toBe(403);
  });
});
