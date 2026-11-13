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

describe('categories', () => {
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
    // 走真实链路注册后提权（access token 直接可用）
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email: 'x@b.com', password: 'longenough1', name: 'X' });
    await prisma.user.update({ where: { id: res.body.user.id }, data: { role: 'ADMIN' } });
    return res.body.accessToken as string;
  }

  it('GET /api/categories 游客可读，返回按 sort 排序的两层树', async () => {
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 2 } });
    await prisma.category.create({ data: { id: 'c2', slug: 'kitchen', nameI18n: { zh: '厨房', en: 'Kitchen' }, sort: 1 } });
    await prisma.category.create({ data: { id: 'c3', slug: 'mug', nameI18n: { zh: '杯子', en: 'Mugs' }, sort: 0, parentId: 'c2' } });
    const res = await request(app.getHttpServer()).get('/api/categories');
    expect(res.status).toBe(200);
    expect(res.body.map((c: { slug: string }) => c.slug)).toEqual(['kitchen', 'home']);
    expect(res.body[0].children[0].slug).toBe('mug');
    expect(res.body[0].nameI18n).toEqual({ zh: '厨房', en: 'Kitchen' });
  });

  it('管理端 CRUD + 删除保护', async () => {
    const token = await adminToken();
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);

    const created = await auth(request(app.getHttpServer()).post('/api/admin/categories'))
      .send({ slug: 'tech', nameI18n: { zh: '数码', en: 'Tech' }, sort: 3 });
    expect(created.status).toBe(201);
    expect(created.body.slug).toBe('tech');

    const patched = await auth(request(app.getHttpServer()).patch(`/api/admin/categories/${created.body.id}`))
      .send({ nameI18n: { zh: '数码科技', en: 'Tech' } });
    expect(patched.status).toBe(200);
    expect(patched.body.nameI18n.zh).toBe('数码科技');

    // 挂一个商品后删除 → 409
    await prisma.product.create({ data: { id: 'p1', categoryId: created.body.id, nameI18n: { zh: '耳机', en: 'HP' }, descriptionI18n: { zh: 'd', en: 'd' }, status: 'ON_SALE' } });
    const denied = await auth(request(app.getHttpServer()).delete(`/api/admin/categories/${created.body.id}`));
    expect(denied.status).toBe(409);
    expect(denied.body.code).toBe(ErrorCodes.CATEGORY_IN_USE);

    await prisma.product.delete({ where: { id: 'p1' } });
    const ok = await auth(request(app.getHttpServer()).delete(`/api/admin/categories/${created.body.id}`));
    expect(ok.status).toBe(204);
  });

  it('404 路径：缺失 id / 缺失 parentId / 空 PATCH', async () => {
    const token = await adminToken();
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);

    const patchMissing = await auth(request(app.getHttpServer()).patch('/api/admin/categories/nope'))
      .send({ nameI18n: { zh: 'x', en: 'x' } });
    expect(patchMissing.status).toBe(404);
    expect(patchMissing.body.code).toBe(ErrorCodes.CATEGORY_NOT_FOUND);

    const delMissing = await auth(request(app.getHttpServer()).delete('/api/admin/categories/nope'));
    expect(delMissing.status).toBe(404);

    const badParent = await auth(request(app.getHttpServer()).post('/api/admin/categories'))
      .send({ slug: 'orphan', nameI18n: { zh: 'x', en: 'x' }, parentId: 'nope' });
    expect(badParent.status).toBe(404);
    expect(badParent.body.code).toBe(ErrorCodes.CATEGORY_NOT_FOUND);

    const created = await auth(request(app.getHttpServer()).post('/api/admin/categories'))
      .send({ slug: 'base', nameI18n: { zh: 'x', en: 'x' } });
    const patchBadParent = await auth(request(app.getHttpServer()).patch(`/api/admin/categories/${created.body.id}`))
      .send({ parentId: 'nope' });
    expect(patchBadParent.status).toBe(404);

    const emptyPatch = await auth(request(app.getHttpServer()).patch(`/api/admin/categories/${created.body.id}`))
      .send({});
    expect(emptyPatch.status).toBe(400);
    expect(emptyPatch.body.code).toBe(ErrorCodes.VALIDATION_FAILED);
  });

  it('parentId 语义：空串拒绝、null 移回根、自环/深环拒绝；重复 slug → 409', async () => {
    const token = await adminToken();
    const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);

    const a = await auth(request(app.getHttpServer()).post('/api/admin/categories'))
      .send({ slug: 'a', nameI18n: { zh: 'A', en: 'A' } });
    const b = await auth(request(app.getHttpServer()).post('/api/admin/categories'))
      .send({ slug: 'b', nameI18n: { zh: 'B', en: 'B' }, parentId: a.body.id });

    // 空串 parentId → 400（schema min(1)）
    const empty = await auth(request(app.getHttpServer()).patch(`/api/admin/categories/${a.body.id}`))
      .send({ parentId: '' });
    expect(empty.status).toBe(400);

    // 自环 → 400 INVALID_STATE
    const self = await auth(request(app.getHttpServer()).patch(`/api/admin/categories/${a.body.id}`))
      .send({ parentId: a.body.id });
    expect(self.status).toBe(400);
    expect(self.body.code).toBe(ErrorCodes.INVALID_STATE);

    // 深环（a 挂到 b 下，b 已在 a 下）→ 400
    const cycle = await auth(request(app.getHttpServer()).patch(`/api/admin/categories/${a.body.id}`))
      .send({ parentId: b.body.id });
    expect(cycle.status).toBe(400);
    expect(cycle.body.code).toBe(ErrorCodes.INVALID_STATE);

    // null → 移回根级（买家树仍可见）
    const root = await auth(request(app.getHttpServer()).patch(`/api/admin/categories/${b.body.id}`))
      .send({ parentId: null });
    expect(root.status).toBe(200);
    const tree = await request(app.getHttpServer()).get('/api/categories');
    expect(tree.body.map((c: { slug: string }) => c.slug).sort()).toEqual(['a', 'b']);

    // 重复 slug → 409 SLUG_TAKEN
    const dup = await auth(request(app.getHttpServer()).post('/api/admin/categories'))
      .send({ slug: 'a', nameI18n: { zh: 'x', en: 'x' } });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe(ErrorCodes.SLUG_TAKEN);
  });

  it('管理端点拒绝非 ADMIN 与游客', async () => {
    const res = await request(app.getHttpServer()).post('/api/admin/categories').send({ slug: 'x', nameI18n: { zh: 'x', en: 'x' } });
    expect(res.status).toBe(401);
    const user = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email: 'u@b.com', password: 'longenough1', name: 'U' });
    const forbidden = await request(app.getHttpServer()).post('/api/admin/categories')
      .set('Authorization', `Bearer ${user.body.accessToken}`)
      .send({ slug: 'y', nameI18n: { zh: 'y', en: 'y' } });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.code).toBe(ErrorCodes.AUTH_FORBIDDEN);
  });
});
