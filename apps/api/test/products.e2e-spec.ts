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

  it('价格筛选单 SKU 落区间语义：跨界多 SKU 不命中', async () => {
    // p4 的 SKU [50, 1000] 与 [200,500] 跨界但无单 SKU 落区间 → 不命中
    await prisma.product.create({
      data: {
        id: 'p4', categoryId: 'c1', status: 'ON_SALE',
        nameI18n: { zh: '跨界商品', en: 'Span Item' }, descriptionI18n: { zh: 'x', en: 'x' },
        skus: { create: [
          { id: 's4a', specName: '低', price: 50, stock: 1, skuCode: 'SP-LO' },
          { id: 's4b', specName: '高', price: 1000, stock: 1, skuCode: 'SP-HI' },
        ] },
      },
    });
    const res = await request(app.getHttpServer()).get('/api/products?minPrice=200&maxPrice=500');
    expect(res.body.items.map((i: { id: string }) => i.id)).toEqual(['p1']); // p4 不在
    const wide = await request(app.getHttpServer()).get('/api/products?minPrice=40&maxPrice=1100');
    expect(wide.body.total).toBe(3); // p4 的两个 SKU 都有落区间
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

describe('products (admin write)', () => {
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

  it('创建商品（嵌套图片/SKU）→ 201；DRAFT 对买家不可见', async () => {
    const token = await adminToken();
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    const res = await auth(request(app.getHttpServer()).post('/api/admin/products'), token).send({
      categoryId: 'c1',
      nameI18n: { zh: '羊毛围巾', en: 'Wool Scarf' },
      descriptionI18n: { zh: '柔软', en: 'soft' },
      images: [{ url: 'https://example.com/s.jpg', sort: 0 }],
      skus: [{ specName: '灰色', price: 199, stock: 5, skuCode: 'SC-GRY' }],
    });
    expect(res.status).toBe(201);
    expect(res.body.skus[0].price).toBe(199);
    // 创建默认 DRAFT → 买家详情 404（预检裁定）
    const detail = await request(app.getHttpServer()).get(`/api/products/${res.body.id}`);
    expect(detail.status).toBe(404);
  });

  it('上架校验：数据漂移（SKU 被清空）→ 400 INVALID_STATE；有有效 SKU → 200', async () => {
    const token = await adminToken();
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    const p = await auth(request(app.getHttpServer()).post('/api/admin/products'), token).send({
      categoryId: 'c1', nameI18n: { zh: 'x', en: 'x' }, descriptionI18n: { zh: 'x', en: 'x' },
      skus: [{ specName: 'a', price: 10, stock: 1, skuCode: 'Z-1' }],
    });
    // 预检裁定：API 强制正价 + ≥1 SKU，INVALID_STATE 防御路径用直删 SKU 模拟数据漂移
    await prisma.productSku.deleteMany({ where: { productId: p.body.id } });
    const bad = await auth(request(app.getHttpServer()).post(`/api/admin/products/${p.body.id}/on-sale`), token);
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe(ErrorCodes.INVALID_STATE);

    await auth(request(app.getHttpServer()).post(`/api/admin/products/${p.body.id}/skus`), token)
      .send({ specName: 'a', price: 10, stock: 1, skuCode: 'Z-1' });
    const ok = await auth(request(app.getHttpServer()).post(`/api/admin/products/${p.body.id}/on-sale`), token);
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('ON_SALE');
  });

  it('SKU 管理：增/改/删，删最后一个 → 409 LAST_SKU', async () => {
    const token = await adminToken();
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    const p = await auth(request(app.getHttpServer()).post('/api/admin/products'), token).send({
      categoryId: 'c1', nameI18n: { zh: 'x', en: 'x' }, descriptionI18n: { zh: 'x', en: 'x' },
      skus: [{ specName: 'a', price: 10, stock: 1, skuCode: 'A-1' }],
    });
    const added = await auth(request(app.getHttpServer()).post(`/api/admin/products/${p.body.id}/skus`), token)
      .send({ specName: 'b', price: 20, stock: 2, skuCode: 'B-1' });
    expect(added.status).toBe(201);

    const patched = await auth(request(app.getHttpServer()).patch(`/api/admin/products/${p.body.id}/skus/${added.body.id}`), token)
      .send({ stock: 9 });
    expect(patched.status).toBe(200);
    expect(patched.body.stock).toBe(9);

    await auth(request(app.getHttpServer()).delete(`/api/admin/products/${p.body.id}/skus/${added.body.id}`), token);
    const last = await auth(request(app.getHttpServer()).delete(`/api/admin/products/${p.body.id}/skus/${p.body.skus[0].id}`), token);
    expect(last.status).toBe(409);
    expect(last.body.code).toBe(ErrorCodes.LAST_SKU);
  });

  it('PATCH 置 ON_SALE 同样受校验；images 事务替换', async () => {
    const token = await adminToken();
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    const p = await auth(request(app.getHttpServer()).post('/api/admin/products'), token).send({
      categoryId: 'c1', nameI18n: { zh: 'x', en: 'x' }, descriptionI18n: { zh: 'x', en: 'x' },
      images: [{ url: 'https://example.com/old.jpg', sort: 0 }],
      skus: [{ specName: 'a', price: 10, stock: 1, skuCode: 'A-1' }],
    });
    // 数据漂移后 PATCH status=ON_SALE 也必须 400（不变量与路径无关）
    await prisma.productSku.deleteMany({ where: { productId: p.body.id } });
    const bypass = await auth(request(app.getHttpServer()).patch(`/api/admin/products/${p.body.id}`), token)
      .send({ status: 'ON_SALE' });
    expect(bypass.status).toBe(400);
    expect(bypass.body.code).toBe(ErrorCodes.INVALID_STATE);

    // images 替换生效（不再静默丢弃）
    await auth(request(app.getHttpServer()).post(`/api/admin/products/${p.body.id}/skus`), token)
      .send({ specName: 'a', price: 10, stock: 1, skuCode: 'A-1' });
    const replaced = await auth(request(app.getHttpServer()).patch(`/api/admin/products/${p.body.id}`), token)
      .send({ images: [{ url: 'https://example.com/new.jpg', sort: 0 }] });
    expect(replaced.status).toBe(200);
    expect(replaced.body.images).toHaveLength(1);
    expect(replaced.body.images[0].url).toBe('https://example.com/new.jpg');
  });

  it('管理端列表：可见全状态并可按 status 过滤；条目带 status + 分页回显', async () => {
    const token = await adminToken();
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    await auth(request(app.getHttpServer()).post('/api/admin/products'), token).send({
      categoryId: 'c1', nameI18n: { zh: 'd1', en: 'd1' }, descriptionI18n: { zh: 'x', en: 'x' },
      skus: [{ specName: 'a', price: 1, stock: 1, skuCode: 'D-1' }],
    });
    const all = await auth(request(app.getHttpServer()).get('/api/admin/products'), token);
    expect(all.body.total).toBe(1);
    expect(all.body.page).toBe(1);
    expect(all.body.limit).toBe(12);
    expect(all.body.items[0].status).toBe('DRAFT');
    const drafts = await auth(request(app.getHttpServer()).get('/api/admin/products?status=DRAFT'), token);
    expect(drafts.body.total).toBe(1);
    const live = await auth(request(app.getHttpServer()).get('/api/admin/products?status=ON_SALE'), token);
    expect(live.body.total).toBe(0);
  });

  it('重复 skuCode → 409 SKU_CODE_TAKEN', async () => {
    const token = await adminToken();
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    const p = await auth(request(app.getHttpServer()).post('/api/admin/products'), token).send({
      categoryId: 'c1', nameI18n: { zh: 'x', en: 'x' }, descriptionI18n: { zh: 'x', en: 'x' },
      skus: [{ specName: 'a', price: 10, stock: 1, skuCode: 'DUP-1' }],
    });
    const dup = await auth(request(app.getHttpServer()).post(`/api/admin/products/${p.body.id}/skus`), token)
      .send({ specName: 'b', price: 20, stock: 1, skuCode: 'DUP-1' });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe(ErrorCodes.SKU_CODE_TAKEN);
  });
});
