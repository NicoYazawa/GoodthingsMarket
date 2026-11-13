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

async function seedCatalog(prisma: PrismaClient) {
  await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
  await prisma.product.create({
    data: {
      id: 'p1', categoryId: 'c1', status: 'ON_SALE',
      nameI18n: { zh: '云感四件套', en: 'Cloud Bedding' },
      descriptionI18n: { zh: '亲肤', en: 'soft' },
      images: { create: [{ id: 'img1', url: 'https://example.com/1.jpg', sort: 0 }] },
      skus: { create: [{ id: 's1', specName: '奶油白/1.8m', price: 399, stock: 10, skuCode: 'BD-W-18' }] },
    },
  });
  await prisma.product.create({
    data: {
      id: 'p2', categoryId: 'c1', status: 'ON_SALE',
      nameI18n: { zh: '香薰蜡烛', en: 'Scented Candle' },
      descriptionI18n: { zh: '香氛', en: 'fragrance' },
      skus: { create: [{ id: 's2', specName: '200g', price: 129, stock: 30, skuCode: 'CD-200' }] },
    },
  });
  await prisma.product.create({
    data: {
      id: 'p3', categoryId: 'c1', status: 'DRAFT',
      nameI18n: { zh: '草稿商品', en: 'Draft Item' },
      descriptionI18n: { zh: 'd', en: 'd' },
      skus: { create: [{ id: 's3', specName: 'x', price: 1, stock: 1, skuCode: 'DR-1' }] },
    },
  });
}

describe('products (buyer read)', () => {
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
  beforeEach(async () => { await resetDb(prisma); await seedCatalog(prisma); });
  afterAll(async () => { await app.close(); await prisma.$disconnect(); });

  it('列表：只出 ON_SALE，分页字段齐全，价格为 number', async () => {
    const res = await request(app.getHttpServer()).get('/api/products');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.page).toBe(1);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0].minPrice).toBeGreaterThan(0);
    expect(typeof res.body.items[0].skus[0].price).toBe('number');
  });

  it('搜索：中英命中，未命中为空', async () => {
    const zh = await request(app.getHttpServer()).get('/api/products?search=香薰');
    expect(zh.body.items.map((i: { id: string }) => i.id)).toEqual(['p2']);
    const en = await request(app.getHttpServer()).get('/api/products?search=cloud');
    expect(en.body.items.map((i: { id: string }) => i.id)).toEqual(['p1']);
    const none = await request(app.getHttpServer()).get('/api/products?search=不存在的词');
    expect(none.body.items).toHaveLength(0);
  });

  it('筛选：价格区间 + 分类', async () => {
    const res = await request(app.getHttpServer()).get('/api/products?minPrice=200&maxPrice=500');
    expect(res.body.items.map((i: { id: string }) => i.id)).toEqual(['p1']);
    const byCat = await request(app.getHttpServer()).get('/api/products?categoryId=c1');
    expect(byCat.body.total).toBe(2);
    const byOther = await request(app.getHttpServer()).get('/api/products?categoryId=nope');
    expect(byOther.body.total).toBe(0);
  });

  it('搜索字面匹配：LIKE 元字符不作通配', async () => {
    // 香薰蜡烛含「香」+ 任意字（unescaped '_' 会命中），字面「香_」应零命中
    const underscore = await request(app.getHttpServer()).get('/api/products?search=' + encodeURIComponent('香_'));
    expect(underscore.body.items).toHaveLength(0);
    // 倒置价格区间 → 400
    const inverted = await request(app.getHttpServer()).get('/api/products?minPrice=500&maxPrice=200');
    expect(inverted.status).toBe(400);
    expect(inverted.body.code).toBe(ErrorCodes.VALIDATION_FAILED);
  });

  it('排序：price_asc / price_desc', async () => {
    const asc = await request(app.getHttpServer()).get('/api/products?sort=price_asc');
    expect(asc.body.items.map((i: { id: string }) => i.id)).toEqual(['p2', 'p1']);
    const desc = await request(app.getHttpServer()).get('/api/products?sort=price_desc');
    expect(desc.body.items.map((i: { id: string }) => i.id)).toEqual(['p1', 'p2']);
  });

  it('详情：ON_SALE 返回全量；DRAFT/不存在 → 404 PRODUCT_NOT_FOUND', async () => {
    const ok = await request(app.getHttpServer()).get('/api/products/p1');
    expect(ok.status).toBe(200);
    expect(ok.body.images).toHaveLength(1);
    expect(ok.body.skus[0].skuCode).toBe('BD-W-18');
    const draft = await request(app.getHttpServer()).get('/api/products/p3');
    expect(draft.status).toBe(404);
    expect(draft.body.code).toBe(ErrorCodes.PRODUCT_NOT_FOUND);
    const missing = await request(app.getHttpServer()).get('/api/products/nope');
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe(ErrorCodes.PRODUCT_NOT_FOUND);
  });
});
