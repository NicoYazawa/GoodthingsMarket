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

describe('admin orders', () => {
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
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    await prisma.product.create({
      data: {
        id: 'p1',
        categoryId: 'c1',
        status: 'ON_SALE',
        nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
        descriptionI18n: { zh: '亲肤', en: 'soft' },
        images: { create: [{ id: 'img1', url: 'https://example.com/1.jpg', sort: 0 }] },
        skus: { create: [{ id: 'sku-1', specName: '奶油白', price: 399, stock: 10, skuCode: 'BD-1' }] },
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

  async function adminToken(): Promise<string> {
    const token = await userToken('admin@b.com');
    await prisma.user.update({ where: { email: 'admin@b.com' }, data: { role: 'ADMIN' } });
    return token;
  }

  const auth = (r: request.Test, token: string) => r.set('Authorization', `Bearer ${token}`);

  async function createOrder(token: string): Promise<string> {
    const userId = (await prisma.user.findFirstOrThrow({ where: { email: 'a@b.com' } })).id;
    const address = await prisma.address.create({
      data: {
        userId,
        receiverName: '张三',
        phone: '13800138000',
        province: '浙江省',
        city: '杭州市',
        district: '西湖区',
        detail: '文一西路 100 号',
        isDefault: true,
      },
    });
    const res = await auth(request(app.getHttpServer()).post('/api/orders'), token).send({
      addressId: address.id,
      items: [{ skuId: 'sku-1', quantity: 1 }],
    });
    return res.body.id as string;
  }

  async function markPaid(orderId: string): Promise<void> {
    await prisma.order.update({ where: { id: orderId }, data: { status: 'PAID', paidAt: new Date() } });
  }

  it('CUSTOMER 访问管理端订单 → 403 AUTH_FORBIDDEN；未登录 → 401', async () => {
    const customer = await userToken('c@b.com');
    const forbidden = await auth(request(app.getHttpServer()).get('/api/admin/orders'), customer);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe('AUTH_FORBIDDEN');

    const anonymous = await request(app.getHttpServer()).get('/api/admin/orders');
    expect(anonymous.status).toBe(401);
  });

  it('管理端列表：status/orderNo 过滤 + 买家信息 + 分页字段', async () => {
    const token = await userToken();
    const orderId = await createOrder(token);
    const admin = await adminToken();

    const list = await auth(request(app.getHttpServer()).get('/api/admin/orders?status=PENDING_PAYMENT'), admin);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    expect(list.body.page).toBe(1);
    expect(list.body.limit).toBe(20);
    expect(list.body.items[0]).toMatchObject({ id: orderId, status: 'PENDING_PAYMENT', user: { email: 'a***@b.com' } });

    const byNo = await auth(request(app.getHttpServer()).get(`/api/admin/orders?orderNo=${list.body.items[0].orderNo}`), admin);
    expect(byNo.body.total).toBe(1);
    expect(byNo.body.items[0].id).toBe(orderId);

    const none = await auth(request(app.getHttpServer()).get('/api/admin/orders?status=COMPLETED'), admin);
    expect(none.body.total).toBe(0);
  });

  it('管理端详情：含买家/地址/条目/时间线/物流字段；不存在 404', async () => {
    const token = await userToken();
    const orderId = await createOrder(token);
    const admin = await adminToken();

    const detail = await auth(request(app.getHttpServer()).get(`/api/admin/orders/${orderId}`), admin);
    expect(detail.status).toBe(200);
    expect(detail.body.order.id).toBe(orderId);
    expect(detail.body.order.trackingNo).toBeNull();
    expect(detail.body.order.carrier).toBeNull();
    expect(detail.body.order.items).toHaveLength(1);
    expect(detail.body.user).toMatchObject({ email: 'a***@b.com', role: 'CUSTOMER' });

    const missing = await auth(request(app.getHttpServer()).get('/api/admin/orders/nope'), admin);
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('ORDER_NOT_FOUND');
  });

  it('发货：PAID→SHIPPED + 物流字段 + history(ADMIN)；重复发货 409；PENDING 发货 409；空单号 400', async () => {
    const token = await userToken();
    const orderId = await createOrder(token);
    const admin = await adminToken();
    await markPaid(orderId);

    const shipped = await auth(request(app.getHttpServer()).post(`/api/admin/orders/${orderId}/ship`), admin).send({
      trackingNo: 'SF123456',
      carrier: '顺丰',
    });
    expect(shipped.status).toBe(200);
    expect(shipped.body.order.status).toBe('SHIPPED');
    expect(shipped.body.order.trackingNo).toBe('SF123456');
    expect(shipped.body.order.carrier).toBe('顺丰');
    expect(shipped.body.order.shippedAt).toBeTruthy();
    expect(shipped.body.order.history.some((h: { toStatus: string; operator: string }) => h.toStatus === 'SHIPPED' && h.operator === 'ADMIN')).toBe(true);

    const again = await auth(request(app.getHttpServer()).post(`/api/admin/orders/${orderId}/ship`), admin).send({ trackingNo: 'X' });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('ORDER_ILLEGAL_TRANSITION');

    const pendingId = await createOrder(token);
    const bad = await auth(request(app.getHttpServer()).post(`/api/admin/orders/${pendingId}/ship`), admin).send({ trackingNo: 'X' });
    expect(bad.status).toBe(409);

    const invalid = await auth(request(app.getHttpServer()).post(`/api/admin/orders/${pendingId}/ship`), admin).send({ trackingNo: '' });
    expect(invalid.status).toBe(400);
  });
  it('列表：orderNo 子串过滤 + limit=2&page=2 分页 + limit>50 → 400', async () => {
    const token = await userToken();
    await createOrder(token);
    await createOrder(token);
    await createOrder(token);
    const admin = await adminToken();

    const all = await auth(request(app.getHttpServer()).get('/api/admin/orders'), admin);
    expect(all.body.total).toBe(3);
    const prefix = String(all.body.items[0].orderNo).slice(0, 8);
    const byPrefix = await auth(request(app.getHttpServer()).get(`/api/admin/orders?orderNo=${prefix}`), admin);
    expect(byPrefix.status).toBe(200);
    expect(byPrefix.body.total).toBe(3); // 子串匹配：精确匹配实现会得到 0

    const page2 = await auth(request(app.getHttpServer()).get('/api/admin/orders?limit=2&page=2'), admin);
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.limit).toBe(2);

    const tooBig = await auth(request(app.getHttpServer()).get('/api/admin/orders?limit=100'), admin);
    expect(tooBig.status).toBe(400);
  });

  it('发货负例：未知订单 404；超长/空白单号 400；CUSTOMER POST 403；并发发货只成功一次', async () => {
    const token = await userToken();
    const orderId = await createOrder(token);
    const admin = await adminToken();
    await markPaid(orderId);

    const unknown = await auth(request(app.getHttpServer()).post('/api/admin/orders/nope/ship'), admin).send({ trackingNo: 'X' });
    expect(unknown.status).toBe(404);
    expect(unknown.body.code).toBe('ORDER_NOT_FOUND');

    const longTracking = await auth(request(app.getHttpServer()).post(`/api/admin/orders/${orderId}/ship`), admin).send({
      trackingNo: 'a'.repeat(65),
    });
    expect(longTracking.status).toBe(400);

    const longCarrier = await auth(request(app.getHttpServer()).post(`/api/admin/orders/${orderId}/ship`), admin).send({
      trackingNo: 'SF1',
      carrier: 'b'.repeat(51),
    });
    expect(longCarrier.status).toBe(400);

    const blank = await auth(request(app.getHttpServer()).post(`/api/admin/orders/${orderId}/ship`), admin).send({ trackingNo: '   ' });
    expect(blank.status).toBe(400);

    const customer = await auth(request(app.getHttpServer()).post(`/api/admin/orders/${orderId}/ship`), token).send({ trackingNo: 'X' });
    expect(customer.status).toBe(403);

    const [first, second] = await Promise.all([
      auth(request(app.getHttpServer()).post(`/api/admin/orders/${orderId}/ship`), admin).send({ trackingNo: 'SF1' }),
      auth(request(app.getHttpServer()).post(`/api/admin/orders/${orderId}/ship`), admin).send({ trackingNo: 'SF2' }),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('SHIPPED');
  });
});
