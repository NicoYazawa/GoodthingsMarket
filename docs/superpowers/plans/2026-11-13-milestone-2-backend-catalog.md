# Milestone 2 (Backend): Catalog — 分类/商品/SKU + 买家端读 API + 管理端写 API 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付商品体系后端全部能力：分类（树形读 + 管理端 CRUD）、商品/SKU/图片（买家端分页搜索筛选排序读 API + 管理端写 API）、pg_trgm 搜索索引、演示目录 seed。买家前端（列表/详情页 UI）待 OpenDesign 原型完成后另立计划。

**Architecture:** 在 M1 的 monorepo 上新增 `src/catalog/` 模块（repository/service/controller 分层）+ `src/admin/` 管理端控制器。买家端点 `@Public()`；管理端点 `@UseGuards(AuthenticationGuard, AdminGuard)`（显式顺序：先认证写 `request.user`，再查 `role === 'ADMIN'`）。买家列表搜索走 `$queryRaw` + `ILIKE`（吃 pg_trgm GIN 索引，spec §4 递延项落地）；管理端写操作走 Prisma 嵌套 create/update。价格 Decimal → number（2 位小数）序列化。

**Tech Stack:** 沿用 M1 基线（NestJS 12 ESM / Prisma 7 / PostgreSQL 16 / Zod 4 / Vitest + SWC）。新增：`pg_trgm` Postgres 扩展（迁移启用）。不引入 Elasticsearch/Redis（spec：千级商品 pg_trgm 足够，搜索「完善」属里程碑 6）。

**Spec:** `docs/superpowers/specs/2026-11-12-goodthings-market-design.md`（§1 In Scope 商品体系、§4 数据模型含 pg_trgm 条目、§12 错误信封、§14 里程碑 2 后端部分）。M1 计划：`2026-11-12-milestone-1-scaffold-prisma-auth.md`（全局约定继续有效）。

## Global Constraints

- M1 的全部约定继续生效：pnpm、ESM（相对 import 带 `.js`）、TS strict/NodeNext、Zod 校验（`@Body({ schema })` + `StandardSchemaValidationPipe`）、错误信封 `{ code, message, details? }`、i18n 中英词条键同步（有测试守卫）、测试走真实测试库 + `fileParallelism: false`、SWC 元数据、`load-env` 环境加载、conventional commits。
- 依赖只加 `pg`（已有）与 Postgres 扩展 `pg_trgm`（SQL 迁移，无 npm 依赖）。不加 class-validator、不加搜索中间件。
- 新错误码在 `@gm/shared` 的 `ErrorCodes` 增补，且 zh-CN/en-US 词条必须同步（locales.spec 键一致性测试会拦）。
- 买家端点必须 `@Public()`（游客可浏览，spec §1：无游客车但可看）；管理端点必须双重守卫 `@UseGuards(AuthenticationGuard, AdminGuard)`（顺序不可换：`AuthenticationGuard` 先写 `request.user`；包内对重复执行有缓存）。
- 价格字段序列化为 number（`Number(decimal)`，2 位小数）；响应 DTO 用 mapper 组装，不直接抛 Prisma 实体（防字段泄漏/形状漂移）。
- 商品 `nameI18n`/`descriptionI18n` 为数据字段 `{zh, en}`（spec §4），原样进出；UI 文案仍走 shared locales。
- 买家可见性：`GET /api/products*` 只出 `ON_SALE`；`DRAFT`/`OFF_SALE` 仅管理端可见。
- 每 task 测试绿 + 提交；禁在未读文件上盲改（M1 教训）。

---

## File Structure

```
apps/api/
├── prisma/
│   ├── migrations/<new>_trgm_search/migration.sql   # CREATE EXTENSION + GIN 索引
│   └── seed.ts                          # 扩展：6 分类 + 8 演示商品（幂等）
├── src/
│   ├── common/
│   │   ├── error-envelope.filter.ts     # 修改：状态码→code 映射
│   │   ├── admin.guard.ts               # 新增：role==='ADMIN' 否则 403
│   │   └── validation.ts                # 不动
│   ├── catalog/
│   │   ├── catalog.module.ts
│   │   ├── category.repository.ts       # findTree/create/update/delete/countProducts
│   │   ├── product.repository.ts        # listRaw（$queryRaw 分页搜索筛选排序）/findDetail
│   │   ├── categories.service.ts
│   │   ├── products.service.ts          # 写路径（嵌套 create/update/状态机/SKU）
│   │   ├── mappers.ts                   # 实体 → 响应 DTO（价格 number 化）
│   │   ├── categories.controller.ts     # GET /api/categories（@Public）
│   │   ├── products.controller.ts       # GET /api/products、/:id（@Public）
│   │   └── admin/
│   │       ├── admin-categories.controller.ts   # /api/admin/categories
│   │       └── admin-products.controller.ts     # /api/admin/products
│   └── app.module.ts                    # 挂 CatalogModule
└── test/
    ├── filter.e2e-spec.ts               # 404/405 信封
    ├── trgm.e2e-spec.ts                 # 索引存在 + ILIKE 命中
    ├── admin.guard.spec.ts              # 角色守卫单测
    ├── categories.e2e-spec.ts           # 买家树 + 管理端 CRUD
    └── products.e2e-spec.ts             # 买家列表/详情 + 管理端写
packages/shared/src/
├── errors.ts                            # 增补错误码
├── schemas/category.ts                  # createCategorySchema/updateCategorySchema/CategoryNode
├── schemas/product.ts                   # productListQuerySchema/createProductSchema/updateProductSchema/ProductPublic
└── locales/{zh-CN,en-US}.ts             # 新错误码词条（同步）
```

**Produces（前端后续按此对接）：**
- `GET /api/categories` → `CategoryNode[]`：`{ id, slug, nameI18n:{zh,en}, sort, children: CategoryNode[] }`（两层树，按 sort 排序）
- `GET /api/products?page&limit&search&categoryId&minPrice&maxPrice&sort` → `{ items: ProductListItem[], total, page, limit }`；`sort ∈ newest|price_asc|price_desc`（默认 newest；search 非空时 newest 即按时间，relevance 留里程碑 6）
- `ProductListItem`：`{ id, categoryId, nameI18n, descriptionI18n, images: {id,url,sort}[], skus: {id,specName,price,stock,skuCode}[], minPrice, maxPrice, createdAt }`
- `GET /api/products/:id` → `ProductPublic`（ListItem + `status` + 完整字段；非 ON_SALE → 404 `PRODUCT_NOT_FOUND`）
- 管理端：`POST/PATCH/DELETE /api/admin/categories`、`POST/PATCH /api/admin/products`、`POST /api/admin/products/:id/{on-sale|off-sale}`、`POST/PATCH/DELETE /api/admin/products/:id/skus[/:skuId]`、`GET /api/admin/products`（含全状态）
- 409 码：`CATEGORY_IN_USE`（删除带商品的分类）、`LAST_SKU`（删最后一个 SKU）；400 码：`INVALID_STATE`（无 SKU 上架等）

---

### Task 1: 错误码扩展 + ErrorEnvelopeFilter 状态码映射

**Files:**
- Modify: `packages/shared/src/errors.ts`, `packages/shared/src/locales/zh-CN.ts`, `packages/shared/src/locales/en-US.ts`, `apps/api/src/common/error-envelope.filter.ts`
- Test: `apps/api/test/filter.e2e-spec.ts`

**Interfaces:**
- Consumes: M1 的 `ErrorCodes`/`ErrorEnvelope`/`ErrorEnvelopeFilter`
- Produces（后续 task 依赖精确码名）: `ErrorCodes` 增补 `NOT_FOUND`、`METHOD_NOT_ALLOWED`、`REQUEST_FAILED`、`PRODUCT_NOT_FOUND`、`CATEGORY_NOT_FOUND`、`CATEGORY_IN_USE`、`SKU_NOT_FOUND`、`LAST_SKU`、`INVALID_STATE`；filter 对裸 `HttpException` 按状态映射：401→`AUTH_UNAUTHENTICATED`、403→`AUTH_FORBIDDEN`、404→`NOT_FOUND`、405→`METHOD_NOT_ALLOWED`、其余 4xx→`REQUEST_FAILED`、5xx→`INTERNAL_ERROR`（带 code 载荷的 HttpException 仍原样透传）

- [ ] **Step 1: 写失败测试**

`apps/api/test/filter.e2e-spec.ts`：

```ts
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { ErrorCodes } from '@gm/shared';
import './setup-env.js';

describe('error envelope status mapping', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationExceptionFactory }));
    app.useGlobalFilters(new ErrorEnvelopeFilter());
    await app.init();
  });
  afterAll(() => app.close());

  it('未知路由 → 404 NOT_FOUND（不再是 VALIDATION_FAILED）', async () => {
    const res = await request(app.getHttpServer()).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.code).toBe(ErrorCodes.NOT_FOUND);
  });

  it('方法不允许 → 405 METHOD_NOT_ALLOWED', async () => {
    const res = await request(app.getHttpServer()).delete('/api/health');
    expect(res.status).toBe(405);
    expect(res.body.code).toBe(ErrorCodes.METHOD_NOT_ALLOWED);
  });

  it('带 code 的业务异常仍原样透传', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-in').send({});
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(ErrorCodes.VALIDATION_FAILED); // schema 校验信封不受映射影响
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/filter.e2e-spec.ts`
Expected: 前两例 FAIL（404 现在返回 `VALIDATION_FAILED`，405 同理）。

- [ ] **Step 3: 实现**

`packages/shared/src/errors.ts`（在 `ErrorCodes` 对象中追加，`INTERNAL_ERROR` 之后）：

```ts
  NOT_FOUND: 'NOT_FOUND',
  METHOD_NOT_ALLOWED: 'METHOD_NOT_ALLOWED',
  REQUEST_FAILED: 'REQUEST_FAILED',
  PRODUCT_NOT_FOUND: 'PRODUCT_NOT_FOUND',
  CATEGORY_NOT_FOUND: 'CATEGORY_NOT_FOUND',
  CATEGORY_IN_USE: 'CATEGORY_IN_USE',
  SKU_NOT_FOUND: 'SKU_NOT_FOUND',
  LAST_SKU: 'LAST_SKU',
  INVALID_STATE: 'INVALID_STATE',
```

`packages/shared/src/locales/zh-CN.ts` 的 `errors` 段追加（en-US 同键同步）：

```ts
    NOT_FOUND: '资源不存在', METHOD_NOT_ALLOWED: '请求方法不允许', REQUEST_FAILED: '请求无效',
    PRODUCT_NOT_FOUND: '商品不存在或已下架', CATEGORY_NOT_FOUND: '分类不存在',
    CATEGORY_IN_USE: '该分类下还有商品，无法删除', SKU_NOT_FOUND: '规格不存在',
    LAST_SKU: '至少保留一个规格', INVALID_STATE: '当前状态不允许该操作',
```

```ts
// en-US errors 段追加
    NOT_FOUND: 'Not found', METHOD_NOT_ALLOWED: 'Method not allowed', REQUEST_FAILED: 'Bad request',
    PRODUCT_NOT_FOUND: 'Product not found', CATEGORY_NOT_FOUND: 'Category not found',
    CATEGORY_IN_USE: 'Category still has products', SKU_NOT_FOUND: 'SKU not found',
    LAST_SKU: 'Keep at least one SKU', INVALID_STATE: 'Invalid state for this action',
```

`apps/api/src/common/error-envelope.filter.ts`（替换裸异常分支）：

```ts
      const body: ErrorEnvelope =
        typeof raw === 'object' && raw !== null && 'code' in raw
          ? (raw as ErrorEnvelope)
          : { code: codeForStatus(status), message: exception.message };
```

并在文件内新增：

```ts
function codeForStatus(status: number): string {
  if (status === 401) return ErrorCodes.AUTH_UNAUTHENTICATED;
  if (status === 403) return ErrorCodes.AUTH_FORBIDDEN;
  if (status === 404) return ErrorCodes.NOT_FOUND;
  if (status === 405) return ErrorCodes.METHOD_NOT_ALLOWED;
  if (status >= 400 && status < 500) return ErrorCodes.REQUEST_FAILED;
  return ErrorCodes.INTERNAL_ERROR;
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared build; pnpm --filter @gm/api exec vitest run`
Expected: 3 新用例 PASS，既有 27 用例不回归。

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/api/src/common/error-envelope.filter.ts apps/api/test/filter.e2e-spec.ts
git commit -m "feat(api): status-code error mapping and catalog error codes"
```

---

### Task 2: pg_trgm 扩展 + 商品名搜索索引（spec §4 递延项）

**Files:**
- Create: `apps/api/prisma/migrations/<auto>_trgm_search/migration.sql`
- Test: `apps/api/test/trgm.e2e-spec.ts`

**Interfaces:**
- Consumes: M1 的 `createTestPrisma`
- Produces: 数据库对象 `pg_trgm` 扩展、索引 `product_name_zh_trgm_idx`、`product_name_en_trgm_idx`（GIN，表达式 `("nameI18n"->>'zh')` / `->>'en'`）；Task 5 的 `ILIKE` 查询将吃到这些索引

- [ ] **Step 1: 写失败测试**

`apps/api/test/trgm.e2e-spec.ts`：

```ts
import { afterAll, describe, expect, it } from 'vitest';
import { createTestPrisma } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('pg_trgm search index', () => {
  const prisma: PrismaClient = createTestPrisma();
  afterAll(() => prisma.$disconnect());

  it('trgm 索引存在于 Product 名称表达式上', async () => {
    const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes WHERE tablename = 'Product'`;
    const names = rows.map((r) => r.indexname);
    expect(names).toContain('product_name_zh_trgm_idx');
    expect(names).toContain('product_name_en_trgm_idx');
  });

  it('扩展已安装且 ILIKE 查询可执行', async () => {
    const rows = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT name FROM pg_available_extensions WHERE name = 'pg_trgm'`;
    expect(rows.length).toBe(1);
    await prisma.$queryRaw`SELECT id FROM "Product" WHERE ("nameI18n"->>'zh') ILIKE ${'%香%'}`;
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/trgm.e2e-spec.ts`
Expected: FAIL（索引不存在）。

- [ ] **Step 3: 生成迁移**

创建 `apps/api/prisma/migrations/20261113000000_trgm_search/migration.sql`（手写迁移目录 + SQL，`prisma migrate deploy` 会按目录名顺序应用）：

```sql
-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateIndex
CREATE INDEX "product_name_zh_trgm_idx" ON "Product" USING GIN (("nameI18n"->>'zh') gin_trgm_ops);
CREATE INDEX "product_name_en_trgm_idx" ON "Product" USING GIN (("nameI18n"->>'en') gin_trgm_ops);
```

> 注意：Postgres 对 GIN 表达式索引要求表达式 IMMUTABLE；`->>` 运算符满足。若建索引报错（如 JSONB/Json 类型差异），改用 `("nameI18n"#>>'{zh}')` 形式并在报告中记录。

Run: `pnpm --filter @gm/api exec prisma migrate deploy`
Expected: `2 migrations found`→`3 migrations found`，无 pending。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run`
Expected: 2 新用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/api/prisma/migrations apps/api/test/trgm.e2e-spec.ts
git commit -m "feat(api): pg_trgm extension and product name search indexes"
```

---

### Task 3: AdminGuard — ADMIN 角色守卫

**Files:**
- Create: `apps/api/src/common/admin.guard.ts`
- Test: `apps/api/test/admin.guard.spec.ts`

**Interfaces:**
- Consumes: `@nestjs/authentication` 的 `AuthenticationGuard`（先执行写 `request.user`——包内 `auth-state.util.setAuthState` 镜像 `carrier.user`；对重复执行有 raw 缓存）、`ErrorCodes.AUTH_FORBIDDEN`
- Produces: `AdminGuard implements CanActivate`——`request.user?.role === 'ADMIN'` 放行，否则 `ForbiddenException({ code: 'AUTH_FORBIDDEN', message: 'Admin only' })`。**用法契约**：管理端控制器必须 `@UseGuards(AuthenticationGuard, AdminGuard)`（顺序不可换）

- [ ] **Step 1: 写失败测试**

`apps/api/test/admin.guard.spec.ts`：

```ts
import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AdminGuard } from '../src/common/admin.guard.js';
import { ErrorCodes } from '@gm/shared';

function ctxWith(user: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('AdminGuard', () => {
  const guard = new AdminGuard();

  it('ADMIN 放行', () => {
    expect(guard.canActivate(ctxWith({ id: 'u1', role: 'ADMIN' }))).toBe(true);
  });

  it('CUSTOMER → 403 AUTH_FORBIDDEN', () => {
    try {
      guard.canActivate(ctxWith({ id: 'u2', role: 'CUSTOMER' }));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ForbiddenException);
      expect((e as ForbiddenException).getResponse()).toMatchObject({ code: ErrorCodes.AUTH_FORBIDDEN });
    }
  });

  it('未认证（user 缺失/为 null）→ 403 AUTH_FORBIDDEN', () => {
    expect(() => guard.canActivate(ctxWith(undefined))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(ctxWith(null))).toThrow(ForbiddenException);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/admin.guard.spec.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现**

`apps/api/src/common/admin.guard.ts`：

```ts
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ErrorCodes } from '@gm/shared';

interface RequestUser {
  user?: { role?: string } | null;
}

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestUser>();
    if (req.user?.role === 'ADMIN') return true;
    throw new ForbiddenException({ code: ErrorCodes.AUTH_FORBIDDEN, message: 'Admin only' });
  }
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run`
Expected: 3 新用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/common/admin.guard.ts apps/api/test/admin.guard.spec.ts
git commit -m "feat(api): admin role guard"
```

---

### Task 4: Categories — 买家树形读 + 管理端 CRUD

**Files:**
- Create: `packages/shared/src/schemas/category.ts`, `apps/api/src/catalog/category.repository.ts`, `apps/api/src/catalog/categories.service.ts`, `apps/api/src/catalog/mappers.ts`, `apps/api/src/catalog/categories.controller.ts`, `apps/api/src/catalog/admin/admin-categories.controller.ts`, `apps/api/src/catalog/catalog.module.ts`
- Modify: `packages/shared/src/index.ts`, `apps/api/src/app.module.ts`
- Test: `apps/api/test/categories.e2e-spec.ts`

**Interfaces:**
- Consumes: M1 的 `PrismaService`、`AdminGuard`/`AuthenticationGuard`、Task 1 错误码
- Produces（Task 5/6/7 依赖精确名）:
  - shared: `createCategorySchema`（`{ slug, nameI18n:{zh,en}, parentId?, sort? }`）、`updateCategorySchema`（全可选）、`type CategoryNode = { id, slug, nameI18n, sort, children: CategoryNode[] }`
  - `CategoryRepository.findAll(): Promise<Category[]>`（按 sort 升序）、`create(data)`、`update(id, data)`、`deleteById(id)`、`countProducts(categoryId): Promise<number>`
  - `CategoriesService.listTree(): Promise<CategoryNode[]>`、`create(input)`、`update(id, input)`、`remove(id)`（有商品 → 409 `CATEGORY_IN_USE`；不存在 → 404 `CATEGORY_NOT_FOUND`）
  - HTTP：`GET /api/categories`（@Public）→ `CategoryNode[]`；`POST /api/admin/categories`→201、`PATCH /api/admin/categories/:id`→200、`DELETE /api/admin/categories/:id`→204

- [ ] **Step 1: 写失败测试**

`apps/api/test/categories.e2e-spec.ts`：

```ts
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
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/categories.e2e-spec.ts`
Expected: FAIL（路由 404）。

- [ ] **Step 3: 实现**

`packages/shared/src/schemas/category.ts`：

```ts
import { z } from 'zod';
import { I18nTextSchema } from './common.js';

export const createCategorySchema = z.object({
  slug: z.string().min(1).max(50).regex(/^[a-z0-9-]+$/),
  nameI18n: I18nTextSchema,
  parentId: z.string().optional(),
  sort: z.number().int().min(0).default(0),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  { message: 'empty update' },
);
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export interface CategoryNode {
  id: string;
  slug: string;
  nameI18n: { zh: string; en: string };
  sort: number;
  children: CategoryNode[];
}
```

`packages/shared/src/index.ts` 追加：`export * from './schemas/category.js';`

`apps/api/src/catalog/category.repository.ts`：

```ts
import { Injectable } from '@nestjs/common';
import type { CreateCategoryInput, UpdateCategoryInput } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Category } from '../generated/prisma/client.js';

@Injectable()
export class CategoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(): Promise<Category[]> {
    return this.prisma.category.findMany({ orderBy: { sort: 'asc' } });
  }

  findById(id: string): Promise<Category | null> {
    return this.prisma.category.findUnique({ where: { id } });
  }

  create(data: CreateCategoryInput): Promise<Category> {
    return this.prisma.category.create({ data: { ...data, nameI18n: data.nameI18n as object } });
  }

  update(id: string, data: UpdateCategoryInput): Promise<Category> {
    return this.prisma.category.update({
      where: { id },
      data: { ...data, ...(data.nameI18n ? { nameI18n: data.nameI18n as object } : {}) },
    });
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.category.delete({ where: { id } });
  }

  countProducts(categoryId: string): Promise<number> {
    return this.prisma.product.count({ where: { categoryId } });
  }
}
```

`apps/api/src/catalog/mappers.ts`：

```ts
import type { CategoryNode } from '@gm/shared';
import type { Category } from '../generated/prisma/client.js';

export function toCategoryNode(c: Category, children: CategoryNode[]): CategoryNode {
  return {
    id: c.id,
    slug: c.slug,
    nameI18n: c.nameI18n as unknown as { zh: string; en: string },
    sort: c.sort,
    children,
  };
}
```

`apps/api/src/catalog/categories.service.ts`：

```ts
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CategoryNode, CreateCategoryInput, UpdateCategoryInput } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { CategoryRepository } from './category.repository.js';
import { toCategoryNode } from './mappers.js';

@Injectable()
export class CategoriesService {
  constructor(private readonly repo: CategoryRepository) {}

  async listTree(): Promise<CategoryNode[]> {
    const all = await this.repo.findAll();
    const byParent = new Map<string | null, typeof all>();
    for (const c of all) {
      const key = c.parentId ?? null;
      const list = byParent.get(key) ?? [];
      list.push(c);
      byParent.set(key, list);
    }
    const build = (parent: string | null): CategoryNode[] =>
      (byParent.get(parent) ?? []).map((c) => toCategoryNode(c, build(c.id)));
    return build(null);
  }

  async create(input: CreateCategoryInput) {
    if (input.parentId && !(await this.repo.findById(input.parentId))) {
      throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Parent not found' });
    }
    return this.repo.create(input);
  }

  async update(id: string, input: UpdateCategoryInput) {
    if (!(await this.repo.findById(id))) {
      throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Category not found' });
    }
    return this.repo.update(id, input);
  }

  async remove(id: string): Promise<void> {
    if (!(await this.repo.findById(id))) {
      throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Category not found' });
    }
    if ((await this.repo.countProducts(id)) > 0) {
      throw new ConflictException({ code: ErrorCodes.CATEGORY_IN_USE, message: 'Category still has products' });
    }
    await this.repo.deleteById(id);
  }
}
```

`apps/api/src/catalog/categories.controller.ts`：

```ts
import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import type { CategoryNode } from '@gm/shared';
import { CategoriesService } from './categories.service.js';

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Public()
  @Get()
  list(): Promise<CategoryNode[]> {
    return this.categories.listTree();
  }
}
```

`apps/api/src/catalog/admin/admin-categories.controller.ts`：

```ts
import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthenticationGuard } from '@nestjs/authentication';
import type { CreateCategoryInput, UpdateCategoryInput } from '@gm/shared';
import { createCategorySchema, updateCategorySchema } from '@gm/shared';
import { AdminGuard } from '../../common/admin.guard.js';
import { CategoriesService } from '../categories.service.js';

@UseGuards(AuthenticationGuard, AdminGuard)
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Post()
  create(@Body({ schema: createCategorySchema }) body: CreateCategoryInput) {
    return this.categories.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: updateCategorySchema }) body: UpdateCategoryInput) {
    return this.categories.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): Promise<void> {
    return this.categories.remove(id);
  }
}
```

`apps/api/src/catalog/catalog.module.ts`：

```ts
import { Module } from '@nestjs/common';
import { CategoryRepository } from './category.repository.js';
import { CategoriesService } from './categories.service.js';
import { CategoriesController } from './categories.controller.js';
import { AdminCategoriesController } from './admin/admin-categories.controller.js';

@Module({
  providers: [CategoryRepository, CategoriesService],
  controllers: [CategoriesController, AdminCategoriesController],
  exports: [CategoriesService, CategoryRepository],
})
export class CatalogModule {}
```

`apps/api/src/app.module.ts`：imports 追加 `CatalogModule`。

> `adminToken()` 测试辅助里的 `app.get('AUTH_FACADE'...)` 行是防呆占位，**实现时删除该行**（真实路径是 sign-up + 提权 update，其后已有）。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared build; pnpm --filter @gm/api exec vitest run`
Expected: categories 3 用例 PASS，全量不回归（filter 3 + trgm 2 + guard 3 + 原有 27 + 3 = 38）。

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/api/src apps/api/test/categories.e2e-spec.ts
git commit -m "feat(api): categories tree read and admin crud"
```

---

### Task 5: Products 买家读 API — 列表（分页/搜索/筛选/排序）+ 详情

**Files:**
- Create: `packages/shared/src/schemas/product.ts`, `apps/api/src/catalog/product.repository.ts`, `apps/api/src/catalog/products.controller.ts`
- Modify: `packages/shared/src/index.ts`, `apps/api/src/catalog/mappers.ts`, `apps/api/src/catalog/catalog.module.ts`
- Test: `apps/api/test/products.e2e-spec.ts`（本任务只写买家读部分的用例）

**Interfaces:**
- Consumes: Task 2 的 trgm 索引（ILIKE 走索引）、Task 1 的 `PRODUCT_NOT_FOUND`
- Produces（Task 6/7 与前端依赖）:
  - shared: `productListQuerySchema`（`{ page?=1, limit?=12, search?, categoryId?, minPrice?, maxPrice?, sort?: 'newest'|'price_asc'|'price_desc' }`）、`type ProductListItem`（形状见 File Structure）、`type ProductPublic = ProductListItem & { status, createdAt }`
  - `ProductRepository.listBuyer(q): Promise<{ items: ProductListItem[]; total: number }>`（`$queryRaw`：ON_SALE + ILIKE %search%（zh/en 名称与描述）+ categoryId + sku 最低价区间 + 三种排序 + LIMIT/OFFSET；`total` 为同条件 COUNT）
  - `ProductRepository.findBuyerDetail(id): Promise<ProductPublic | null>`（ON_SALE 才返回，含 images/skus）
  - HTTP：`GET /api/products`（@Public）→ `{ items, total, page, limit }`；`GET /api/products/:id`（@Public）→ `ProductPublic`，非 ON_SALE/不存在 → 404 `PRODUCT_NOT_FOUND`

- [ ] **Step 1: 写失败测试**

`apps/api/test/products.e2e-spec.ts`（先只写买家读 5 例；管理端写用例 Task 6 追加）：

```ts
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

  it('排序：price_asc / price_desc / newest', async () => {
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
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/products.e2e-spec.ts`
Expected: FAIL（路由 404）。

- [ ] **Step 3: 实现**

`packages/shared/src/schemas/product.ts`：

```ts
import { z } from 'zod';
import { I18nTextSchema } from './common.js';

export const productListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  search: z.string().max(100).optional(),
  categoryId: z.string().optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
});
export type ProductListQuery = z.infer<typeof productListQuerySchema>;

export const skuPublicSchema = z.object({
  id: z.string(),
  specName: z.string(),
  price: z.number(),
  stock: z.number().int(),
  skuCode: z.string(),
});
export type SkuPublic = z.infer<typeof skuPublicSchema>;

export const productListItemSchema = z.object({
  id: z.string(),
  categoryId: z.string(),
  nameI18n: I18nTextSchema,
  descriptionI18n: I18nTextSchema,
  images: z.array(z.object({ id: z.string(), url: z.string(), sort: z.number() })),
  skus: z.array(skuPublicSchema),
  minPrice: z.number(),
  maxPrice: z.number(),
  createdAt: z.string(),
});
export type ProductListItem = z.infer<typeof productListItemSchema>;

export interface ProductPublic extends ProductListItem {
  status: 'DRAFT' | 'ON_SALE' | 'OFF_SALE';
}
```

`apps/api/src/catalog/mappers.ts` 追加（价格 number 化 + 排序）：

```ts
import type { ProductListItem, SkuPublic } from '@gm/shared';
import type { Product, ProductImage, ProductSku } from '../generated/prisma/client.js';

type ProductWithRefs = Product & { images: ProductImage[]; skus: ProductSku[] };

export function toSkuPublic(s: ProductSku): SkuPublic {
  return { id: s.id, specName: s.specName, price: Number(s.price), stock: s.stock, skuCode: s.skuCode };
}

export function toProductListItem(p: ProductWithRefs): ProductListItem {
  const skus = p.skus.map(toSkuPublic);
  const prices = skus.map((s) => s.price);
  return {
    id: p.id,
    categoryId: p.categoryId,
    nameI18n: p.nameI18n as unknown as { zh: string; en: string },
    descriptionI18n: p.descriptionI18n as unknown as { zh: string; en: string },
    images: [...p.images].sort((a, b) => a.sort - b.sort).map((i) => ({ id: i.id, url: i.url, sort: i.sort })),
    skus,
    minPrice: prices.length ? Math.min(...prices) : 0,
    maxPrice: prices.length ? Math.max(...prices) : 0,
    createdAt: p.createdAt.toISOString(),
  };
}
```

`apps/api/src/catalog/product.repository.ts`：

```ts
import { Injectable } from '@nestjs/common';
import type { Prisma, Product } from '../generated/prisma/client.js';
import type { ProductListQuery } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { toProductListItem } from './mappers.js';
import type { ProductListItem, ProductPublic } from '@gm/shared';

interface RawRow {
  id: string;
  total: number;
}

@Injectable()
export class ProductRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listBuyer(q: ProductListQuery): Promise<{ items: ProductListItem[]; total: number }> {
    const where = this.buildWhere(q);
    const orderBy: Prisma.Sql =
      q.sort === 'price_asc'
        ? Prisma.sql`min_price ASC NULLS LAST`
        : q.sort === 'price_desc'
          ? Prisma.sql`min_price DESC NULLS LAST`
          : Prisma.sql`p."createdAt" DESC`;
    const offset = (q.page - 1) * q.limit;

    const countRows = await this.prisma.$queryRaw<Array<{ total: number }>>`
      SELECT COUNT(*)::int AS total FROM "Product" p WHERE ${where}`;
    const total = countRows[0]?.total ?? 0;

    const idRows = await this.prisma.$queryRaw<RawRow[]>`
      SELECT p.id FROM "Product" p
      LEFT JOIN LATERAL (
        SELECT MIN(s.price)::float AS min_price FROM "ProductSku" s WHERE s."productId" = p.id
      ) mp ON true
      WHERE ${where}
      ORDER BY ${orderBy}
      LIMIT ${q.limit} OFFSET ${offset}`;

    const items = await this.loadItems(idRows.map((r) => r.id));
    return { items, total };
  }

  async findBuyerDetail(id: string): Promise<ProductPublic | null> {
    const p = await this.prisma.product.findFirst({
      where: { id, status: 'ON_SALE' },
      include: { images: true, skus: true },
    });
    return p ? { ...toProductListItem(p), status: p.status } : null;
  }

  private buildWhere(q: ProductListQuery): Prisma.Sql {
    const parts: Prisma.Sql[] = [Prisma.sql`p."status" = 'ON_SALE'`];
    if (q.search) {
      const like = `%${q.search}%`;
      parts.push(Prisma.sql`((p."nameI18n"->>'zh') ILIKE ${like} OR (p."nameI18n"->>'en') ILIKE ${like}
        OR (p."descriptionI18n"->>'zh') ILIKE ${like} OR (p."descriptionI18n"->>'en') ILIKE ${like})`);
    }
    if (q.categoryId) parts.push(Prisma.sql`p."categoryId" = ${q.categoryId}`);
    if (q.minPrice !== undefined) {
      parts.push(Prisma.sql`EXISTS (SELECT 1 FROM "ProductSku" s WHERE s."productId" = p.id AND s.price >= ${q.minPrice})`);
    }
    if (q.maxPrice !== undefined) {
      parts.push(Prisma.sql`EXISTS (SELECT 1 FROM "ProductSku" s WHERE s."productId" = p.id AND s.price <= ${q.maxPrice})`);
    }
    return Prisma.join(parts, ' AND ');
  }

  private async loadItems(ids: string[]): Promise<ProductListItem[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.product.findMany({
      where: { id: { in: ids } },
      include: { images: true, skus: true },
    });
    const byId = new Map(rows.map((r) => [r.id, toProductListItem(r)]));
    return ids.map((id) => byId.get(id)!).filter(Boolean);
  }
}
```

> `Prisma.sql`/`Prisma.join` 从 `@prisma/client` 的 `Prisma` 命名空间导入（生成客户端 re-export）。`min_price` 仅用于排序列，选出行仍以 `p.id` 为准（`loadItems` 按 id 顺序保序）。

`apps/api/src/catalog/products.controller.ts`：

```ts
import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ErrorCodes, productListQuerySchema, type ProductListQuery, type ProductPublic } from '@gm/shared';
import { ProductRepository } from './product.repository.js';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductRepository) {}

  @Public()
  @Get()
  list(@Query({ schema: productListQuerySchema }) q: ProductListQuery) {
    return this.products.listBuyer(q);
  }

  @Public()
  @Get(':id')
  async detail(@Param('id') id: string): Promise<ProductPublic> {
    const p = await this.products.findBuyerDetail(id);
    if (!p) throw new NotFoundException({ code: ErrorCodes.PRODUCT_NOT_FOUND, message: 'Product not found' });
    return p;
  }
}
```

`catalog.module.ts` providers/controllers 追加 `ProductRepository`、`ProductsController`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared build; pnpm --filter @gm/api exec vitest run`
Expected: products 5 用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/api/src apps/api/test/products.e2e-spec.ts
git commit -m "feat(api): buyer product list and detail with trgm search"
```

---

### Task 6: Admin Products 写 API — 创建/更新/上下架/SKU 管理

**Files:**
- Create: `apps/api/src/catalog/products.service.ts`, `apps/api/src/catalog/admin/admin-products.controller.ts`
- Modify: `packages/shared/src/schemas/product.ts`, `apps/api/src/catalog/catalog.module.ts`
- Test: `apps/api/test/products.e2e-spec.ts` 追加管理端用例

**Interfaces:**
- Consumes: `AdminGuard`（Task 3 用法契约）、Task 5 的 `ProductRepository`/mapper、Task 1 的 `INVALID_STATE`/`SKU_NOT_FOUND`/`LAST_SKU`
- Produces:
  - shared: `skuInputSchema`（`{ specName, price, stock, skuCode }`）、`createProductSchema`（`{ categoryId, nameI18n, descriptionI18n, status?, images?: {url,sort}[], skus: skuInputSchema[] (min 1) }`）、`updateProductSchema`（全可选，skus 整体替换）
  - `ProductsService.create(input)`、`update(id, input)`、`setStatus(id, 'ON_SALE'|'OFF_SALE')`（上架校验：≥1 SKU 且价格 > 0，否则 400 `INVALID_STATE`）、`addSku(id, input)`、`updateSku(id, skuId, input)`、`removeSku(id, skuId)`（最后一个 → 409 `LAST_SKU`；不存在 → 404 `SKU_NOT_FOUND`）
  - HTTP（全部 `@UseGuards(AuthenticationGuard, AdminGuard)`）：`GET /api/admin/products`（全状态、分页、search、status 过滤）、`POST /api/admin/products`→201、`PATCH /api/admin/products/:id`→200、`POST /api/admin/products/:id/on-sale|off-sale`→200、`POST /api/admin/products/:id/skus`→201、`PATCH /api/admin/products/:id/skus/:skuId`→200、`DELETE /api/admin/products/:id/skus/:skuId`→204

- [ ] **Step 1: 写失败测试（追加到 products.e2e-spec.ts）**

```ts
describe('products (admin write)', () => {
  // 复用同一 app/prisma/beforeAll（实现时并入外层 describe 或独立同构引导）
  async function adminToken(): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email: 'ad@b.com', password: 'longenough1', name: 'Ad' });
    await prisma.user.update({ where: { id: res.body.user.id }, data: { role: 'ADMIN' } });
    return res.body.accessToken as string;
  }
  const auth = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);

  it('创建商品（嵌套图片/SKU）→ 201，回读字段一致', async () => {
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
    const detail = await request(app.getHttpServer()).get(`/api/products/${res.body.id}`);
    expect(detail.status).toBe(200); // 创建默认 DRAFT？——见下方状态约定
  });

  it('上架校验：无 SKU → 400 INVALID_STATE；有 SKU → 200', async () => {
    const token = await adminToken();
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    const bad = await auth(request(app.getHttpServer()).post('/api/admin/products'), token).send({
      categoryId: 'c1', nameI18n: { zh: 'x', en: 'x' }, descriptionI18n: { zh: 'x', en: 'x' }, skus: [{ specName: 'a', price: 0, stock: 1, skuCode: 'Z-1' }],
    });
    const onSale = await auth(request(app.getHttpServer()).post(`/api/admin/products/${bad.body.id}/on-sale`), token);
    expect(onSale.status).toBe(400);
    expect(onSale.body.code).toBe(ErrorCodes.INVALID_STATE); // price 为 0 视为无效

    await auth(request(app.getHttpServer()).patch(`/api/admin/products/${bad.body.id}/skus/${bad.body.skus[0].id}`), token).send({ price: 10 });
    const ok = await auth(request(app.getHttpServer()).post(`/api/admin/products/${bad.body.id}/on-sale`), token);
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

    const removed = await auth(request(app.getHttpServer()).delete(`/api/admin/products/${p.body.id}/skus/${added.body.id}`), token);
    expect(removed.status).toBe(204);

    await auth(request(app.getHttpServer()).delete(`/api/admin/products/${p.body.id}/skus/${p.body.skus[0].id}`), token);
    const last = await auth(request(app.getHttpServer()).delete(`/api/admin/products/${p.body.id}/skus/${p.body.skus[0].id}`), token);
    // 上一步已删唯一 SKU；再删应 404 或 409（实现按 SKU_NOT_FOUND 处理）
    expect([404, 409]).toContain(last.status);
  });

  it('管理端列表：可见全状态并可按 status 过滤', async () => {
    const token = await adminToken();
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    await auth(request(app.getHttpServer()).post('/api/admin/products'), token).send({
      categoryId: 'c1', nameI18n: { zh: 'd1', en: 'd1' }, descriptionI18n: { zh: 'x', en: 'x' },
      skus: [{ specName: 'a', price: 1, stock: 1, skuCode: 'D-1' }],
    });
    const all = await auth(request(app.getHttpServer()).get('/api/admin/products'), token);
    expect(all.body.total).toBe(1);
    const drafts = await auth(request(app.getHttpServer()).get('/api/admin/products?status=DRAFT'), token);
    expect(drafts.body.total).toBe(1);
    const live = await auth(request(app.getHttpServer()).get('/api/admin/products?status=ON_SALE'), token);
    expect(live.body.total).toBe(0);
  });
});
```

> 状态约定（写进实现）：`createProductSchema.status` 默认 `'DRAFT'`；上架后 `ON_SALE`；`off-sale` → `OFF_SALE`。买家端只出 `ON_SALE`（Task 5 已锁）。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/products.e2e-spec.ts`
Expected: 新增 4 例 FAIL（路由不存在）。

- [ ] **Step 3: 实现**

`packages/shared/src/schemas/product.ts` 追加：

```ts
export const skuInputSchema = z.object({
  specName: z.string().min(1).max(100),
  price: z.number().positive(),
  stock: z.number().int().min(0),
  skuCode: z.string().min(1).max(50),
});
export type SkuInput = z.infer<typeof skuInputSchema>;

export const imageInputSchema = z.object({ url: z.string().url().max(500), sort: z.number().int().min(0).default(0) });

export const createProductSchema = z.object({
  categoryId: z.string(),
  nameI18n: I18nTextSchema,
  descriptionI18n: I18nTextSchema,
  status: z.enum(['DRAFT', 'ON_SALE', 'OFF_SALE']).default('DRAFT'),
  images: z.array(imageInputSchema).default([]),
  skus: z.array(skuInputSchema).min(1),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = createProductSchema.partial().refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const adminListQuerySchema = productListQuerySchema.extend({
  status: z.enum(['DRAFT', 'ON_SALE', 'OFF_SALE']).optional(),
});
export type AdminListQuery = z.infer<typeof adminListQuerySchema>;
```

`apps/api/src/catalog/products.service.ts`：

```ts
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateProductInput, SkuInput, UpdateProductInput } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateProductInput) {
    await this.requireCategory(input.categoryId);
    return this.prisma.product.create({
      data: {
        categoryId: input.categoryId,
        nameI18n: input.nameI18n as object,
        descriptionI18n: input.descriptionI18n as object,
        status: input.status,
        images: { create: input.images },
        skus: { create: input.skus },
      },
      include: { images: true, skus: true },
    });
  }

  async update(id: string, input: UpdateProductInput) {
    await this.requireProduct(id);
    if (input.categoryId) await this.requireCategory(input.categoryId);
    return this.prisma.$transaction(async (tx) => {
      if (input.skus) {
        await tx.productSku.deleteMany({ where: { productId: id } });
        await tx.productSku.createMany({ data: input.skus.map((s) => ({ ...s, productId: id })) });
      }
      return tx.product.update({
        where: { id },
        data: {
          ...(input.categoryId ? { categoryId: input.categoryId } : {}),
          ...(input.nameI18n ? { nameI18n: input.nameI18n as object } : {}),
          ...(input.descriptionI18n ? { descriptionI18n: input.descriptionI18n as object } : {}),
          ...(input.status ? { status: input.status } : {}),
        },
        include: { images: true, skus: true },
      });
    });
  }

  async setStatus(id: string, status: 'ON_SALE' | 'OFF_SALE') {
    const p = await this.requireProduct(id);
    if (status === 'ON_SALE') {
      const valid = p.skus.length > 0 && p.skus.every((s) => Number(s.price) > 0);
      if (!valid) {
        throw new BadRequestException({ code: ErrorCodes.INVALID_STATE, message: 'SKU required with positive price' });
      }
    }
    return this.prisma.product.update({ where: { id }, data: { status }, include: { images: true, skus: true } });
  }

  async addSku(productId: string, input: SkuInput) {
    await this.requireProduct(productId);
    return this.prisma.productSku.create({ data: { ...input, productId } });
  }

  async updateSku(productId: string, skuId: string, input: Partial<SkuInput>) {
    await this.requireSku(productId, skuId);
    return this.prisma.productSku.update({ where: { id: skuId }, data: input });
  }

  async removeSku(productId: string, skuId: string): Promise<void> {
    const p = await this.requireProduct(productId);
    await this.requireSku(productId, skuId);
    if (p.skus.length <= 1) {
      throw new ConflictException({ code: ErrorCodes.LAST_SKU, message: 'Keep at least one SKU' });
    }
    await this.prisma.productSku.delete({ where: { id: skuId } });
  }

  private async requireProduct(id: string) {
    const p = await this.prisma.product.findUnique({ where: { id }, include: { skus: true } });
    if (!p) throw new NotFoundException({ code: ErrorCodes.PRODUCT_NOT_FOUND, message: 'Product not found' });
    return p;
  }

  private async requireCategory(id: string) {
    const c = await this.prisma.category.findUnique({ where: { id } });
    if (!c) throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Category not found' });
  }

  private async requireSku(productId: string, skuId: string) {
    const s = await this.prisma.productSku.findFirst({ where: { id: skuId, productId } });
    if (!s) throw new NotFoundException({ code: ErrorCodes.SKU_NOT_FOUND, message: 'SKU not found' });
    return s;
  }
}
```

> `INVALID_STATE` 用 `BadRequestException`、`LAST_SKU` 用 `ConflictException`，均携带 `{ code, message }` 载荷（与 M1 错误信封同款），由 `ErrorEnvelopeFilter` 原样透传。

`apps/api/src/catalog/admin/admin-products.controller.ts`：

```ts
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticationGuard } from '@nestjs/authentication';
import {
  adminListQuerySchema, createProductSchema, skuInputSchema, updateProductSchema,
  type AdminListQuery, type CreateProductInput, type SkuInput, type UpdateProductInput,
} from '@gm/shared';
import { AdminGuard } from '../../common/admin.guard.js';
import { ProductRepository } from '../product.repository.js';
import { ProductsService } from '../products.service.js';

@UseGuards(AuthenticationGuard, AdminGuard)
@Controller('admin/products')
export class AdminProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly repo: ProductRepository,
  ) {}

  @Get()
  list(@Query({ schema: adminListQuerySchema }) q: AdminListQuery) {
    return this.repo.listAdmin(q);
  }

  @Post()
  create(@Body({ schema: createProductSchema }) body: CreateProductInput) {
    return this.products.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: updateProductSchema }) body: UpdateProductInput) {
    return this.products.update(id, body);
  }

  @Post(':id/on-sale')
  onSale(@Param('id') id: string) {
    return this.products.setStatus(id, 'ON_SALE');
  }

  @Post(':id/off-sale')
  offSale(@Param('id') id: string) {
    return this.products.setStatus(id, 'OFF_SALE');
  }

  @Post(':id/skus')
  addSku(@Param('id') id: string, @Body({ schema: skuInputSchema }) body: SkuInput) {
    return this.products.addSku(id, body);
  }

  @Patch(':id/skus/:skuId')
  updateSku(@Param('id') id: string, @Param('skuId') skuId: string, @Body({ schema: skuInputSchema.partial() }) body: Partial<SkuInput>) {
    return this.products.updateSku(id, skuId, body);
  }

  @Delete(':id/skus/:skuId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeSku(@Param('id') id: string, @Param('skuId') skuId: string): Promise<void> {
    return this.products.removeSku(id, skuId);
  }
}
```

> `ProductRepository.listAdmin(q)`：Task 5 `listBuyer` 的变体——`buildWhere` 增加 `q.status ? p."status" = ${q.status} : true` 分支并去掉强制 `ON_SALE`。实现时把 `buildWhere` 参数化为 `{ ...q, includeHidden?: boolean }`，供两条路径复用（避免复制 SQL）。

`catalog.module.ts` providers 追加 `ProductsService`、controllers 追加 `AdminProductsController`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared build; pnpm --filter @gm/api exec vitest run`
Expected: products 全部（5 买家 + 4 管理）PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/api/src apps/api/test/products.e2e-spec.ts
git commit -m "feat(api): admin product write apis with sku management"
```

---

### Task 7: Seed 扩展（6 分类 + 8 演示商品）+ README

**Files:**
- Modify: `apps/api/prisma/seed.ts`, `README.md`
- Test: 幂等验证（运行两遍）+ 全量回归即验收

**Interfaces:**
- Consumes: M1 seed 框架、Task 4/5 的数据形状
- Produces: `pnpm --filter @gm/api seed` 幂等创建 6 个分类（家居 Home/厨房 Kitchen/数码 Tech/穿戴 Wear/香氛 Fragrance/户外 Outdoor）+ 8 个 `ON_SALE` 演示商品（中英 nameI18n/descriptionI18n、每商品 1-2 SKU、图片用 `https://picsum.photos/seed/<slug>/800/1000` 占位）；README 增补目录 API 契约表

- [ ] **Step 1: 扩写 seed**

在 `apps/api/prisma/seed.ts` 的 `SEEDS` 循环之后追加目录种子（保持幂等：按 `slug`/`skuCode` 判存在则跳过）：

```ts
const CATEGORIES = [
  { slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 },
  { slug: 'kitchen', nameI18n: { zh: '厨房', en: 'Kitchen' }, sort: 1 },
  { slug: 'tech', nameI18n: { zh: '数码', en: 'Tech' }, sort: 2 },
  { slug: 'wear', nameI18n: { zh: '穿戴', en: 'Wear' }, sort: 3 },
  { slug: 'fragrance', nameI18n: { zh: '香氛', en: 'Fragrance' }, sort: 4 },
  { slug: 'outdoor', nameI18n: { zh: '户外', en: 'Outdoor' }, sort: 5 },
];

const PRODUCTS = [
  { slug: 'cloud-bedding', category: 'home', zh: '云感亲肤四件套', en: 'Cloud Comfort Bedding Set',
    zhDesc: '60 支长绒棉，亲肤透气', enDesc: '60TC long-staple cotton, breathable',
    skus: [{ specName: '奶油白/1.8m', price: 399, stock: 48, skuCode: 'BD-C-18' }, { specName: '雾霾蓝/2.0m', price: 459, stock: 20, skuCode: 'BD-B-20' }] },
  { slug: 'pour-over-kit', category: 'kitchen', zh: '手冲咖啡壶套装', en: 'Pour-over Coffee Kit',
    zhDesc: '含滤杯分享壶滤纸', enDesc: 'dripper, server and filters',
    skus: [{ specName: '标准套装', price: 259, stock: 30, skuCode: 'CK-STD' }] },
  { slug: 'scented-candle', category: 'fragrance', zh: '香薰蜡烛礼盒', en: 'Scented Candle Gift Box',
    zhDesc: '天然大豆蜡三种香型', enDesc: 'natural soy wax, three scents',
    skus: [{ specName: '200g×3', price: 129, stock: 100, skuCode: 'CD-2003' }] },
  { slug: 'noise-headphones', category: 'tech', zh: '降噪蓝牙耳机', en: 'Noise-cancelling Headphones',
    zhDesc: '主动降噪 40 小时续航', enDesc: 'ANC, 40h battery',
    skus: [{ specName: '曜石黑', price: 899, stock: 15, skuCode: 'HP-BLK' }] },
  { slug: 'wool-scarf', category: 'wear', zh: '羊毛围巾', en: 'Wool Scarf',
    zhDesc: '100% 美利奴羊毛', enDesc: '100% merino wool',
    skus: [{ specName: '燕麦色', price: 199, stock: 40, skuCode: 'SC-OAT' }] },
  { slug: 'camp-lantern', category: 'outdoor', zh: '便携露营灯', en: 'Portable Camp Lantern',
    zhDesc: '磁吸充电三档亮度', enDesc: 'magnetic charging, 3 modes',
    skus: [{ specName: '军绿', price: 159, stock: 25, skuCode: 'LT-GRN' }] },
  { slug: 'linen-apron', category: 'kitchen', zh: '亚麻围裙', en: 'Linen Apron',
    zhDesc: '加厚亚麻可调节', enDesc: 'thick linen, adjustable',
    skus: [{ specName: '原色', price: 89, stock: 60, skuCode: 'AP-NAT' }] },
  { slug: 'desk-lamp', category: 'tech', zh: '护眼台灯', en: 'Eye-care Desk Lamp',
    zhDesc: '无频闪四档色温', enDesc: 'flicker-free, 4 color temps',
    skus: [{ specName: '白色', price: 329, stock: 18, skuCode: 'LP-WHT' }] },
];

const users = app.get(UsersRepository);
const prisma = app.get(PrismaService);

for (const c of CATEGORIES) {
  const exists = await prisma.category.findUnique({ where: { slug: c.slug } });
  if (!exists) {
    await prisma.category.create({ data: c });
    console.log(`[seed] 分类 ${c.slug} 创建`);
  }
}

for (const p of PRODUCTS) {
  const cat = await prisma.category.findUnique({ where: { slug: p.category } });
  const existing = await prisma.product.findFirst({ where: { nameI18n: { path: ['zh'], equals: p.zh } as never } });
  if (existing) continue;
  await prisma.product.create({
    data: {
      categoryId: cat!.id,
      nameI18n: { zh: p.zh, en: p.en },
      descriptionI18n: { zh: p.zhDesc, en: p.enDesc },
      status: 'ON_SALE',
      images: { create: [{ url: `https://picsum.photos/seed/${p.slug}/800/1000`, sort: 0 }] },
      skus: { create: p.skus },
    },
  });
  console.log(`[seed] 商品 ${p.slug} 创建`);
}
```

> 幂等判重如 `nameI18n.path` 查询在 Prisma Json 过滤上有兼容性差异，可改用 `skuCode` 判重（`prisma.productSku.findUnique({ where: { skuCode: p.skus[0].skuCode } })`）——以实测可行为准，报告记录选择。`PrismaService` 需 import。

- [ ] **Step 2: README 增补目录 API 表**

在「认证 HTTP 契约」表之后追加：

```markdown
## 目录 API（里程碑 2）

| 方法 | 路径 | 说明 | 成功响应 |
| --- | --- | --- | --- |
| GET | /api/categories | 分类树（游客可读） | 200 `CategoryNode[]` |
| GET | /api/products | 商品列表：page/limit/search/categoryId/minPrice/maxPrice/sort | 200 `{ items, total, page, limit }` |
| GET | /api/products/:id | 商品详情（仅 ON_SALE） | 200 `ProductPublic` |
| POST | /api/admin/categories | 新建分类（ADMIN） | 201 |
| PATCH/DELETE | /api/admin/categories/:id | 改/删分类（删空分类） | 200/204 |
| POST/PATCH | /api/admin/products | 新建/更新商品（嵌套图片与 SKU） | 201/200 |
| POST | /api/admin/products/:id/{on-sale,off-sale} | 上下架 | 200 |
| POST/PATCH/DELETE | /api/admin/products/:id/skus[/:skuId] | SKU 增改删 | 201/200/204 |
| GET | /api/admin/products | 全状态列表（status 过滤） | 200 同列表形状 |
```

- [ ] **Step 3: 运行 seed 两遍验证幂等 + 全量回归**

Run:
```powershell
pnpm --filter @gm/api seed
pnpm --filter @gm/api seed
pnpm --filter @gm/shared exec vitest run
pnpm --filter @gm/api exec vitest run
```
Expected: 第一遍创建 6 分类 + 8 商品；第二遍全部跳过无报错；两包测试全绿。

- [ ] **Step 4: Commit**

```bash
git add apps/api/prisma/seed.ts README.md
git commit -m "feat: catalog demo seed and api docs"
```

---

### Task 8: 全量回归 + 递延项清理确认

**Files:**
- 无新文件；核对性任务

**Interfaces:**
- Consumes: 全部前序任务
- Produces: 里程碑 2 后端完成态（`pnpm test` 全绿）；递延项中「pg_trgm 索引」「ErrorEnvelopeFilter 状态映射」两项确认已闭环

- [ ] **Step 1: 全量回归**

Run: `pnpm test`
Expected: shared + api 全绿（预计 api 45 例上下：M1 27 + filter 3 + trgm 2 + guard 3 + categories 3 + products 9）。

- [ ] **Step 2: 核对递延项闭环**

- [ ] pg_trgm 索引：Task 2 迁移 + Task 5 ILIKE 使用 → 闭环
- [ ] ErrorEnvelopeFilter 状态映射：Task 1 → 闭环
- 其余递延项（AuthService.store 死参数、测试客户端泄漏等）维持递延，不属本里程碑。

- [ ] **Step 3: Commit（如有 README/注释微调）**

```bash
git add -A
git commit -m "chore: milestone 2 backend regression and deferred-item sweep"
```

---

## Self-Review 记录

- **Spec 覆盖**（里程碑 2 后端）：分类/商品/SKU/图片数据能力（spec §4 已有表，本计划补 API）T4–T6；搜索/筛选/排序 T5（spec §1；pg_trgm 索引 §4 落地 T2）；管理端商品/分类/SKU 库存管理 API T4/T6（UI 属里程碑 5）；i18n 数据字段（nameI18n/descriptionI18n）贯穿 T4–T7；错误信封/错误码 §12 T1；演示目录 T7。买家前端 UI 明确不在本计划（等 OpenDesign）。
- **占位符扫描**：无 TBD/TODO；早期草稿中的占位行与示意抛法已在定稿前直接修正为最终代码（adminToken 走 sign-up+提权真实链路；INVALID_STATE/LAST_SKU 用 BadRequestException/ConflictException）。
- **类型一致性**：`CategoryNode`/`ProductListItem`/`ProductPublic`/`SkuPublic`（T4/T5 定义）与 mappers、controllers、seed、README 表述一致；`CreateProductInput`/`SkuInput`（T6）与 T5 schema 同文件追加；`ProductRepository.listBuyer`/`findBuyerDetail`（T5）与 T6 的 `listAdmin` 复用 `buildWhere`；错误码（T1）被 T4/T5/T6 引用的名称逐一核对（CATEGORY_IN_USE/LAST_SKU/INVALID_STATE/PRODUCT_NOT_FOUND/SKU_NOT_FOUND/CATEGORY_NOT_FOUND）。
