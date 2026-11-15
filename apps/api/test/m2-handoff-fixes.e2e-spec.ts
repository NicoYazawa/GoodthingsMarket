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

describe('M2 衔接修复', () => {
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

  async function adminToken(): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email: 'ad@b.com', password: 'longenough1', name: 'Ad' });
    await prisma.user.update({ where: { id: res.body.user.id }, data: { role: 'ADMIN' } });
    return res.body.accessToken as string;
  }
  const auth = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);

  async function seedProductWithSku(skuId: string, skuCode: string) {
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    await prisma.product.create({
      data: {
        id: 'p1', categoryId: 'c1', status: 'ON_SALE',
        nameI18n: { zh: 'x', en: 'x' }, descriptionI18n: { zh: 'x', en: 'x' },
        skus: { create: [{ id: skuId, specName: 'a', price: 10, stock: 5, skuCode }] },
      },
    });
  }

  it('removeSku 被购物车引用时清理引用而非 500', async () => {
    const token = await adminToken();
    await seedProductWithSku('sku-1', 'K-1');
    // 保留第二个 SKU 以免触发 LAST_SKU 守卫（M2 既有契约：至少保留一个规格）
    await prisma.productSku.create({ data: { id: 'sku-1b', productId: 'p1', specName: 'b', price: 20, stock: 5, skuCode: 'K-1B' } });
    await prisma.cart.create({ data: { userId: (await prisma.user.findFirstOrThrow()).id, items: { create: [{ skuId: 'sku-1', quantity: 1 }] } } });
    const res = await auth(request(app.getHttpServer()).delete('/api/admin/products/p1/skus/sku-1'), token);
    expect(res.status).toBe(204);
    expect(await prisma.productSku.findUnique({ where: { id: 'sku-1' } })).toBeNull();
    expect(await prisma.cartItem.count()).toBe(0);
  });

  it('update skus 按 id 对齐：保留 id（购物车引用不失效），缺省删除并清理引用', async () => {
    const token = await adminToken();
    await seedProductWithSku('sku-1', 'K-1');
    await prisma.cart.create({ data: { userId: (await prisma.user.findFirstOrThrow()).id, items: { create: [{ skuId: 'sku-1', quantity: 2 }] } } });
    // payload 带原 id 更新价格，并新增一个无 id 的 sku
    const res = await auth(request(app.getHttpServer()).patch('/api/admin/products/p1'), token).send({
      skus: [
        { id: 'sku-1', specName: 'a', price: 12, stock: 5, skuCode: 'K-1' },
        { specName: 'b', price: 20, stock: 3, skuCode: 'K-2' },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.skus).toHaveLength(2);
    // sku-1 id 未变、价格已更新、购物车引用仍有效
    const s1 = await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-1' } });
    expect(Number(s1.price)).toBe(12);
    expect(await prisma.cartItem.findFirst({ where: { skuId: 'sku-1' } })).not.toBeNull();

    // payload 缺省 sku-1 → 删除并清理购物车引用
    const res2 = await auth(request(app.getHttpServer()).patch('/api/admin/products/p1'), token).send({
      skus: [{ specName: 'b', price: 20, stock: 3, skuCode: 'K-2' }],
    });
    expect(res2.status).toBe(200);
    expect(await prisma.productSku.findUnique({ where: { id: 'sku-1' } })).toBeNull();
    expect(await prisma.cartItem.findFirst({ where: { skuId: 'sku-1' } })).toBeNull();
  });

  it('update skus id 归属校验：外来 id 404、重复 id 400', async () => {
    const token = await adminToken();
    await seedProductWithSku('sku-1', 'K-1');
    await prisma.category.create({ data: { id: 'c2', slug: 'tech', nameI18n: { zh: '数码', en: 'Tech' }, sort: 1 } });
    await prisma.product.create({
      data: {
        id: 'p2', categoryId: 'c2', status: 'DRAFT',
        nameI18n: { zh: 'y', en: 'y' }, descriptionI18n: { zh: 'y', en: 'y' },
        skus: { create: [{ id: 'sku-2', specName: 'c', price: 1, stock: 1, skuCode: 'K-2' }] },
      },
    });

    // 外来 id（属于 p2）出现在 p1 的 payload → 404，且 p2 的 sku 不被改写
    const foreign = await auth(request(app.getHttpServer()).patch('/api/admin/products/p1'), token).send({
      skus: [{ id: 'sku-2', specName: 'HACKED', price: 1, stock: 1, skuCode: 'K-2' }],
    });
    expect(foreign.status).toBe(404);
    expect(foreign.body.code).toBe(ErrorCodes.SKU_NOT_FOUND);
    expect((await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-2' } })).specName).toBe('c');

    // 重复 id → 400
    const dup = await auth(request(app.getHttpServer()).patch('/api/admin/products/p1'), token).send({
      skus: [
        { id: 'sku-1', specName: 'a', price: 10, stock: 5, skuCode: 'K-1' },
        { id: 'sku-1', specName: 'a2', price: 11, stock: 5, skuCode: 'K-1' },
      ],
    });
    expect(dup.status).toBe(400);
    expect(dup.body.code).toBe(ErrorCodes.VALIDATION_FAILED);
  });

  it('update 嵌套 skus 撞重复 skuCode → 409 SKU_CODE_TAKEN', async () => {
    const token = await adminToken();
    await seedProductWithSku('sku-1', 'K-1');
    await prisma.category.create({ data: { id: 'c2', slug: 'tech', nameI18n: { zh: '数码', en: 'Tech' }, sort: 1 } });
    await prisma.product.create({
      data: {
        id: 'p2', categoryId: 'c2', status: 'DRAFT',
        nameI18n: { zh: 'y', en: 'y' }, descriptionI18n: { zh: 'y', en: 'y' },
        skus: { create: [{ id: 'sku-2', specName: 'c', price: 1, stock: 1, skuCode: 'K-OTHER' }] },
      },
    });
    const res = await auth(request(app.getHttpServer()).patch('/api/admin/products/p2'), token).send({
      skus: [{ id: 'sku-2', specName: 'c', price: 1, stock: 1, skuCode: 'K-1' }],
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe(ErrorCodes.SKU_CODE_TAKEN);
  });
});
