import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { ErrorCodes } from '@gm/shared';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('orders', () => {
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
        id: 'p1', categoryId: 'c1', status: 'ON_SALE',
        nameI18n: { zh: '云感四件套', en: 'Cloud' }, descriptionI18n: { zh: '亲肤', en: 'soft' },
        images: { create: [{ id: 'img1', url: 'https://example.com/1.jpg', sort: 0 }] },
        skus: { create: [{ id: 'sku-1', specName: '奶油白/1.8m', price: 399, stock: 10, skuCode: 'BD-1' }] },
      },
    });
  });
  afterAll(async () => { await app.close(); await prisma.$disconnect(); });

  async function userToken(email = 'a@b.com'): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email, password: 'longenough1', name: 'U' });
    return res.body.accessToken as string;
  }
  const auth = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);

  async function makeAddress(userId: string): Promise<string> {
    const a = await prisma.address.create({
      data: { userId, receiverName: '张三', phone: '13800138000', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号', isDefault: true },
    });
    return a.id;
  }

  it('下单：快照 + 扣库存 + 建 history + 清购物车 + cancelDeadline', async () => {
    const token = await userToken();
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const addressId = await makeAddress(userId);
    await auth(request(app.getHttpServer()).post('/api/cart/items'), token).send({ skuId: 'sku-1', quantity: 2 });

    const res = await auth(request(app.getHttpServer()).post('/api/orders'), token).send({
      addressId,
      items: [{ skuId: 'sku-1', quantity: 2 }],
    });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('PENDING_PAYMENT');
    expect(res.body.totalAmount).toBe(798);
    expect(res.body.cancelDeadline).toBeTruthy();
    expect(res.body.items[0]).toMatchObject({
      productNameSnapshot: '云感四件套',
      skuSpecSnapshot: '奶油白/1.8m',
      priceSnapshot: 399,
      quantity: 2,
      imageUrlSnapshot: 'https://example.com/1.jpg',
    });
    expect(res.body.history[0]).toMatchObject({ fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'USER' });

    // 库存原子扣减
    const sku = await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-1' } });
    expect(sku.stock).toBe(8);
    // 购物车清理
    expect(await prisma.cartItem.count()).toBe(0);
  });

  it('库存不足 → 400 INSUFFICIENT_STOCK 且无订单/无扣减', async () => {
    const token = await userToken();
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const addressId = await makeAddress(userId);
    const res = await auth(request(app.getHttpServer()).post('/api/orders'), token).send({
      addressId,
      items: [{ skuId: 'sku-1', quantity: 11 }],
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(ErrorCodes.INSUFFICIENT_STOCK);
    expect(await prisma.order.count()).toBe(0);
    expect((await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-1' } })).stock).toBe(10);
  });

  it('orderNo 冲突重试一次后成功', async () => {
    const token = await userToken();
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const addressId = await makeAddress(userId);
    // 定格时钟用真实当前时刻（JWT iat 不落入未来），随机数首次命中预插冲突号，重试换号成功
    const fixedNow = Date.now();
    await prisma.order.create({
      data: {
        orderNo: `GM${fixedNow}5500`, userId, addressSnapshot: {}, totalAmount: 1, status: 'CANCELLED',
      },
    });
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(fixedNow);
    const randSpy = vi.spyOn(Math, 'random').mockReturnValueOnce(0.5).mockReturnValue(0.7);
    try {
      const res = await auth(request(app.getHttpServer()).post('/api/orders'), token).send({
        addressId,
        items: [{ skuId: 'sku-1', quantity: 1 }],
      });
      expect(res.status).toBe(201);
      expect(res.body.orderNo).not.toBe(`GM${fixedNow}5500`);
    } finally {
      nowSpy.mockRestore();
      randSpy.mockRestore();
    }
  });

  it('地址非本人 404；SKU 不可售 400', async () => {
    const t1 = await userToken('a@b.com');
    const t2 = await userToken('b@b.com');
    const u1 = await prisma.user.findFirstOrThrow({ where: { email: 'a@b.com' } });
    const addressId = await makeAddress(u1.id);
    const notMine = await auth(request(app.getHttpServer()).post('/api/orders'), t2).send({
      addressId,
      items: [{ skuId: 'sku-1', quantity: 1 }],
    });
    expect(notMine.status).toBe(404);
    expect(notMine.body.code).toBe(ErrorCodes.ADDRESS_NOT_FOUND);

    await prisma.product.update({ where: { id: 'p1' }, data: { status: 'OFF_SALE' } });
    const offSale = await auth(request(app.getHttpServer()).post('/api/orders'), t1).send({
      addressId,
      items: [{ skuId: 'sku-1', quantity: 1 }],
    });
    expect(offSale.status).toBe(400);
    expect(offSale.body.code).toBe(ErrorCodes.SKU_UNAVAILABLE);
  });

  it('列表/详情/取消回滚库存/确认收货', async () => {
    const token = await userToken();
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const addressId = await makeAddress(userId);
    await auth(request(app.getHttpServer()).post('/api/orders'), token).send({
      addressId,
      items: [{ skuId: 'sku-1', quantity: 3 }],
    });

    const list = await auth(request(app.getHttpServer()).get('/api/orders'), token);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    expect(list.body.page).toBe(1);
    expect(list.body.items[0].status).toBe('PENDING_PAYMENT');

    const orderId = list.body.items[0].id;
    const detail = await auth(request(app.getHttpServer()).get(`/api/orders/${orderId}`), token);
    expect(detail.status).toBe(200);
    expect(detail.body.items).toHaveLength(1);
    // M5：订单详情返回物流字段（未发货为 null）
    expect(detail.body.trackingNo).toBeNull();
    expect(detail.body.carrier).toBeNull();

    // 取消 → 回滚库存
    const cancelled = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/cancel`), token);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('CANCELLED');
    expect((await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-1' } })).stock).toBe(10);

    // 二次取消 → 409
    const again = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/cancel`), token);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe(ErrorCodes.ORDER_ILLEGAL_TRANSITION);
  });

  it('并发双击取消：恰好一个 200，库存只回滚一次', async () => {
    const token = await userToken();
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const addressId = await makeAddress(userId);
    const created = await auth(request(app.getHttpServer()).post('/api/orders'), token).send({
      addressId,
      items: [{ skuId: 'sku-1', quantity: 4 }],
    });
    expect((await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-1' } })).stock).toBe(6);

    const orderId = created.body.id;
    const results = await Promise.all([
      auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/cancel`), token),
      auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/cancel`), token),
    ]);
    const ok = results.filter((r) => r.status === 200);
    const denied = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(1);
    expect(denied).toHaveLength(1);
    expect(denied[0].body.code).toBe(ErrorCodes.ORDER_ILLEGAL_TRANSITION);
    // 库存恰好回滚一次（6+4=10，而非 14）
    expect((await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-1' } })).stock).toBe(10);
  });

  it('游客 401', async () => {
    expect((await request(app.getHttpServer()).get('/api/orders')).status).toBe(401);
    expect((await request(app.getHttpServer()).post('/api/orders').send({})).status).toBe(401);
  });

  it('确认收货：SHIPPED→COMPLETED；未发货确认 → 409；他人订单 404', async () => {
    const token = await userToken();
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const addressId = await makeAddress(userId);
    const created = await auth(request(app.getHttpServer()).post('/api/orders'), token).send({
      addressId,
      items: [{ skuId: 'sku-1', quantity: 1 }],
    });
    const orderId = created.body.id;

    // 未发货就确认收货 → 409
    const early = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/confirm-receipt`), token);
    expect(early.status).toBe(409);

    // 模拟 M5 发货（直改状态供本测试）
    await prisma.order.update({ where: { id: orderId }, data: { status: 'SHIPPED', shippedAt: new Date() } });
    const done = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/confirm-receipt`), token);
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('COMPLETED');

    // 他人订单 404
    const other = await userToken('b@b.com');
    expect((await auth(request(app.getHttpServer()).get(`/api/orders/${orderId}`), other)).status).toBe(404);
    expect((await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/cancel`), other)).status).toBe(404);
  });

  it('并发下单超卖：恰好一个 201，库存只扣一次', async () => {
    const token = await userToken();
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const addressId = await makeAddress(userId);
    // 库存 10，两路并发各买 6 → 恰好一路成功
    const results = await Promise.all([
      auth(request(app.getHttpServer()).post('/api/orders'), token).send({ addressId, items: [{ skuId: 'sku-1', quantity: 6 }] }),
      auth(request(app.getHttpServer()).post('/api/orders'), token).send({ addressId, items: [{ skuId: 'sku-1', quantity: 6 }] }),
    ]);
    const ok = results.filter((r) => r.status === 201);
    const denied = results.filter((r) => r.status === 400);
    expect(ok).toHaveLength(1);
    expect(denied).toHaveLength(1);
    expect(denied[0].body.code).toBe(ErrorCodes.INSUFFICIENT_STOCK);
    expect((await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-1' } })).stock).toBe(4);
  });

  it('SKU 被硬删的订单仍可取消（用户路径容错）', async () => {
    const token = await userToken();
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const addressId = await makeAddress(userId);
    const created = await auth(request(app.getHttpServer()).post('/api/orders'), token).send({
      addressId,
      items: [{ skuId: 'sku-1', quantity: 2 }],
    });
    // 模拟管理端硬删 SKU（OrderItem.skuId 无 FK，快照仍在）
    await prisma.productSku.deleteMany({});
    const cancelled = await auth(request(app.getHttpServer()).post(`/api/orders/${created.body.id}/cancel`), token);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('CANCELLED');
  });

  it('列表按 status 过滤', async () => {
    const token = await userToken();
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const addressId = await makeAddress(userId);
    await auth(request(app.getHttpServer()).post('/api/orders'), token).send({
      addressId,
      items: [{ skuId: 'sku-1', quantity: 1 }],
    });
    const pending = await auth(request(app.getHttpServer()).get('/api/orders?status=PENDING_PAYMENT'), token);
    expect(pending.body.total).toBe(1);
    const paid = await auth(request(app.getHttpServer()).get('/api/orders?status=PAID'), token);
    expect(paid.body.total).toBe(0);
  });
});
