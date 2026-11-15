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

describe('cart', () => {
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
        nameI18n: { zh: '云感四件套', en: 'Cloud' }, descriptionI18n: { zh: 'd', en: 'd' },
        images: { create: [{ id: 'img1', url: 'https://example.com/1.jpg', sort: 0 }] },
        skus: { create: [{ id: 'sku-1', specName: '奶油白', price: 399, stock: 10, skuCode: 'BD-1' }] },
      },
    });
  });
  afterAll(async () => { await app.close(); await prisma.$disconnect(); });

  async function userToken(email = 'a@b.com'): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email, password: 'longenough1', name: 'U' });
    return res.body.accessToken as string;
  }
  const auth = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);

  it('游客 401；加购累加、改量、删除', async () => {
    expect((await request(app.getHttpServer()).get('/api/cart')).status).toBe(401);
    const token = await userToken();

    const add1 = await auth(request(app.getHttpServer()).post('/api/cart/items'), token).send({ skuId: 'sku-1', quantity: 1 });
    expect(add1.status).toBe(201);
    expect(add1.body.items[0].quantity).toBe(1);
    expect(add1.body.totalAmount).toBe(399);

    // 同 sku 再加 → 累加
    const add2 = await auth(request(app.getHttpServer()).post('/api/cart/items'), token).send({ skuId: 'sku-1', quantity: 2 });
    expect(add2.body.items[0].quantity).toBe(3);
    expect(add2.body.totalAmount).toBe(1197);

    const itemId = add2.body.items[0].id;
    const patched = await auth(request(app.getHttpServer()).patch(`/api/cart/items/${itemId}`), token).send({ quantity: 5 });
    expect(patched.body.items[0].quantity).toBe(5);

    const removed = await auth(request(app.getHttpServer()).delete(`/api/cart/items/${itemId}`), token);
    expect(removed.status).toBe(204);
    expect((await auth(request(app.getHttpServer()).get('/api/cart'), token)).body.items).toHaveLength(0);
  });

  it('校验：SKU 不可售 / 超库存 / 条目不存在', async () => {
    const token = await userToken();
    const unavailable = await auth(request(app.getHttpServer()).post('/api/cart/items'), token).send({ skuId: 'nope', quantity: 1 });
    expect(unavailable.status).toBe(400);
    expect(unavailable.body.code).toBe(ErrorCodes.SKU_UNAVAILABLE);

    await prisma.product.update({ where: { id: 'p1' }, data: { status: 'OFF_SALE' } });
    const offSale = await auth(request(app.getHttpServer()).post('/api/cart/items'), token).send({ skuId: 'sku-1', quantity: 1 });
    expect(offSale.status).toBe(400);
    expect(offSale.body.code).toBe(ErrorCodes.SKU_UNAVAILABLE);
    await prisma.product.update({ where: { id: 'p1' }, data: { status: 'ON_SALE' } });

    const over = await auth(request(app.getHttpServer()).post('/api/cart/items'), token).send({ skuId: 'sku-1', quantity: 11 });
    expect(over.status).toBe(400);
    expect(over.body.code).toBe(ErrorCodes.INSUFFICIENT_STOCK);

    const missing = await auth(request(app.getHttpServer()).patch('/api/cart/items/nope'), token).send({ quantity: 1 });
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe(ErrorCodes.CART_ITEM_NOT_FOUND);
  });
});
