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

describe('search ranking (pg_trgm)', () => {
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
        id: 'p-exact',
        categoryId: 'c1',
        status: 'ON_SALE',
        nameI18n: { zh: '云感四件套', en: 'Cloud Bedding' },
        descriptionI18n: { zh: '亲肤', en: 'soft' },
        skus: { create: [{ id: 's-exact', specName: 'x', price: 399, stock: 5, skuCode: 'BD-E' }] },
      },
    });
    // 更晚创建但名称更长：若不做相似度排序，会按 createdAt 排在前面
    await prisma.product.create({
      data: {
        id: 'p-long',
        categoryId: 'c1',
        status: 'ON_SALE',
        nameI18n: { zh: '云感四件套加厚款', en: 'Cloud Bedding Plus' },
        descriptionI18n: { zh: '加厚', en: 'thick' },
        createdAt: new Date(Date.now() + 5_000),
        skus: { create: [{ id: 's-long', specName: 'x', price: 499, stock: 5, skuCode: 'BD-L' }] },
      },
    });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('搜索：ILIKE 命中 + pg_trgm 相似度排序（精确名称优先于更长名称）', async () => {
    const res = await request(app.getHttpServer()).get('/api/products').query({ search: '云感四件套' });
    expect(res.status).toBe(200);
    expect(res.body.items.map((item: { id: string }) => item.id)).toEqual(['p-exact', 'p-long']);
    expect(res.body.items[0].id).toBe('p-exact');
  });

  it('搜索无结果：total=0 且 items 为空', async () => {
    const res = await request(app.getHttpServer()).get('/api/products').query({ search: '不存在的商品xyz' });
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
    expect(res.body.items).toEqual([]);
  });
});
