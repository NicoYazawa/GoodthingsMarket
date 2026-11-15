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
});
