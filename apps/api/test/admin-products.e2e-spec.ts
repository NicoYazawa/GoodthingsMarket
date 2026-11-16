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

describe('admin products', () => {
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
    await prisma.product.create({
      data: {
        id: 'p2',
        categoryId: 'c1',
        status: 'OFF_SALE',
        nameI18n: { zh: '下架商品', en: 'Off sale' },
        descriptionI18n: { zh: 'd', en: 'd' },
        images: { create: [{ id: 'img2', url: 'https://example.com/2.jpg', sort: 0 }] },
        skus: { create: [{ id: 'sku-2', specName: '雾霾蓝', price: 199, stock: 3, skuCode: 'BD-2' }] },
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

  it('管理端商品详情：ADMIN 可读任意状态（含下架）；CUSTOMER 403；不存在 404', async () => {
    const admin = await adminToken();
    const offSale = await auth(request(app.getHttpServer()).get('/api/admin/products/p2'), admin);
    expect(offSale.status).toBe(200);
    expect(offSale.body.status).toBe('OFF_SALE');
    expect(offSale.body.skus).toHaveLength(1);

    const customer = await userToken('c@b.com');
    const forbidden = await auth(request(app.getHttpServer()).get('/api/admin/products/p1'), customer);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe('AUTH_FORBIDDEN');

    const missing = await auth(request(app.getHttpServer()).get('/api/admin/products/nope'), admin);
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('PRODUCT_NOT_FOUND');
  });
});
