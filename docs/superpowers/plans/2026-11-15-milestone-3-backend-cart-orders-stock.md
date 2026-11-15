# Milestone 3 (Backend): 购物车 + 订单状态机 + 库存 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付交易闭环的后端核心：登录态购物车、收货地址管理、订单创建（含库存原子扣减与快照）、订单状态机（白名单迁移 + 状态历史）、取消回滚库存、超时取消与自动完成扫描器。支付（M4）与发货（M5）只需调用状态机既有迁移。

**Architecture:** 在 M2 的 `src/catalog/` 旁新增 `src/orders/`（order-state-machine / orders.service / orders.controller / orders.scheduler）与 `src/cart/`（cart.service / cart.controller）、`src/addresses/`。状态迁移集中在 `OrderStateMachine.transition(tx, order, to, operator, note)`——白名单校验 + 写 `OrderStatusHistory` + 盖时间戳，M4 支付回调与 M5 发货未来直接调用它。库存扣减用事务内条件递减（`updateMany stock >= n`），取消用增量回滚。超时取消/自动完成用 `@nestjs/schedule` 分钟级 Cron（不引入外部队列）。

**Tech Stack:** 沿用 M1/M2 基线（NestJS 12 ESM / Prisma 7 / PostgreSQL 16 / Zod 4 / Vitest+SWC）。新增依赖：`@nestjs/schedule`（选支持 Nest 12 的当前稳定版）。

**Spec:** `docs/superpowers/specs/2026-11-12-goodthings-market-design.md`（§6 订单状态机与库存 为本计划的绑定条款；§4 数据模型 Cart/CartItem/Order/OrderItem/OrderStatusHistory/Address 已在 M1 建表）。M2 计划全局约定继续生效。

## Global Constraints

- M1/M2 全部约定继续生效（ESM `.js` 后缀、Zod `@Body({ schema })`、错误信封 `{ code, message, details? }`、zh/en 词条键同步测试守卫、真实测试库 + `fileParallelism: false`、conventional commits、响应走 mapper 不直出 Prisma 实体、管理端 `@UseGuards(AuthenticationGuard, AdminGuard)`）。
- **无游客购物车**（spec §1 Out of Scope）：`/api/cart*`、`/api/orders*`、`/api/addresses*` 一律不加 `@Public()`——全局守卫默认拒绝，游客 401。
- **衔接约束 1（M2 终审交接）**：SKU 更新语义必须保持 `ProductSku.id` 稳定——`CartItem.skuId` 外键为 Restrict（schema.prisma:135），M2 的「skus 整体 deleteMany+createMany 替换」会在有购物车引用时抛 P2003 → 500。本计划将 `update()` 的 skus 语义改为**按 id 对齐**（带 id 则 upsert 更新、不带 id 则新建、payload 缺省的行删除），被删除 SKU 的购物车引用在同一事务内清理。
- **衔接约束 2（M2 终审交接）**：`removeSku` 与购物车引用的冲突规则 = **事务内先删除引用该 SKU 的 CartItem，再删 SKU**（管理员删 SKU 不阻塞买家、买家购物车不留死链）。`OrderItem.skuId` 无外键（快照表），不受影响。
- **衔接约束 3（M2 parked）**：`products.service.ts` 的 `update()`（嵌套 skus 替换）撞重复 `skuCode` 时 P2002 须映射 409 `SKU_CODE_TAKEN`（与 create/addSku 同款 `rethrowSkuCodeTaken`）。
- **衔接约束 4（M2 parked）**：分类祖先环检测去掉 `hops < 10` 截断，改 visited-Set（防超深环静默丢子树）。
- 库存扣减必须是**条件原子递减**（`updateMany({ where: { id, stock: { gte: qty } } })` 计数判定），禁读-后-写；不足 → 400 `INSUFFICIENT_STOCK`，整个下单事务回滚。
- 订单快照：下单时把 `productNameSnapshot`（nameI18n.zh）、`skuSpecSnapshot`、`priceSnapshot`、`imageUrlSnapshot`（第一张图 URL）写入 OrderItem；此后商品改名/改价不影响历史订单。**价格以服务端 SKU 价为准**，忽略客户端传价。
- 状态机白名单迁移（spec §6）：`PENDING_PAYMENT → PAID | CANCELLED`，`PAID → SHIPPED`，`SHIPPED → COMPLETED`；其余（含 CANCELLED/COMPLETED/REFUNDING/REFUNDED 的一切出边）非法 → 409 `ORDER_ILLEGAL_TRANSITION`。每次迁移写 `OrderStatusHistory`（fromStatus/toStatus/operator/note）并盖 `paidAt/shippedAt/completedAt`。REFUNDING/REFUNDED 为二期，迁移表中为空集。
- 取消（用户或超时）必须**回滚库存**（按 OrderItem 逐行 increment）；取消仅允许 `PENDING_PAYMENT`。
- 超时取消：下单记 `cancelDeadline = createdAt + 30 分钟`（支付页倒计时 29:59 的来源）；分钟级 Cron 扫描执行，operator=`SYSTEM`。`SHIPPED` 超 7 天自动 `COMPLETED`（spec §6「发货后 7 天」），operator=`SYSTEM`。
- 订单归属：买家只能看/操作自己的订单与地址，他人资源一律 404（不泄漏存在性）。

---

## File Structure

```
packages/shared/src/
├── errors.ts                        # 增补 7 个错误码
├── locales/{zh-CN,en-US}.ts         # 同步词条
└── schemas/
    ├── address.ts                   # createAddressSchema/updateAddressSchema/AddressPublic
    ├── cart.ts                      # addItemSchema/updateItemSchema/CartItemPublic/CartPublic
    └── order.ts                     # createOrderSchema/orderListQuerySchema/OrderDetail/OrderListItem/OrderStatus 等
apps/api/src/
├── common/admin.guard.ts            # 不动（M2）
├── catalog/products.service.ts      # 修改：skus upsert-by-id + 清理购物车引用 + P2002 映射
├── catalog/categories.service.ts    # 修改：环检测 visited-Set
├── addresses/
│   ├── addresses.module.ts
│   ├── addresses.service.ts
│   └── addresses.controller.ts      # /api/addresses CRUD
├── cart/
│   ├── cart.module.ts
│   ├── cart.service.ts
│   └── cart.controller.ts           # /api/cart 读 + items 增改删
├── orders/
│   ├── orders.module.ts
│   ├── order-state-machine.ts       # 白名单迁移 + history + 时间戳
│   ├── orders.service.ts            # create/cancel/confirmReceipt/list/detail + 库存事务
│   ├── orders.scheduler.ts          # Cron：超时取消 + 7 天自动完成
│   └── orders.controller.ts         # /api/orders
└── app.module.ts                    # 挂 AddressesModule/CartModule/OrdersModule + ScheduleModule
apps/api/test/
├── m2-handoff-fixes.e2e-spec.ts     # Task 1
├── addresses.e2e-spec.ts            # Task 2
├── cart.e2e-spec.ts                 # Task 3
├── order-state-machine.spec.ts      # Task 4（单测）
├── orders.e2e-spec.ts               # Task 5/6
└── orders.scheduler.spec.ts         # Task 7
```

**Produces（M4/M5/前端按此对接）：**
- `OrderStateMachine.transition(tx, order, to, operator, note?): Promise<Order>`（M4 支付回调调 `to='PAID'`、M5 发货调 `to='SHIPPED'`）
- `OrdersService.create(userId, input)` / `cancel(userId, orderId)` / `confirmReceipt(userId, orderId)` / `list(userId, q)` / `detail(userId, orderId)`
- 新错误码：`ADDRESS_NOT_FOUND`、`CART_EMPTY`、`CART_ITEM_NOT_FOUND`、`ORDER_NOT_FOUND`、`ORDER_ILLEGAL_TRANSITION`、`INSUFFICIENT_STOCK`、`SKU_UNAVAILABLE`
- HTTP：`/api/addresses*`、`/api/cart*`、`/api/orders*`（形状见各任务）

---

### Task 1: M3 错误码 + M2 衔接修复（groundwork）

**Files:**
- Modify: `packages/shared/src/errors.ts`, `packages/shared/src/locales/zh-CN.ts`, `packages/shared/src/locales/en-US.ts`, `apps/api/src/catalog/products.service.ts`, `apps/api/src/catalog/categories.service.ts`, `apps/api/src/catalog/admin/admin-products.controller.ts`
- Test: `apps/api/test/m2-handoff-fixes.e2e-spec.ts`

**Interfaces:**
- Consumes: M2 的 `ProductsService`/`CategoriesService`/`ErrorCodes`
- Produces（后续任务依赖精确码名）：`ErrorCodes` 增补 `ADDRESS_NOT_FOUND`、`CART_EMPTY`、`CART_ITEM_NOT_FOUND`、`ORDER_NOT_FOUND`、`ORDER_ILLEGAL_TRANSITION`、`INSUFFICIENT_STOCK`、`SKU_UNAVAILABLE`；`updateProductSchema` 的 skus 条目带可选 `id`（upsert-by-id 语义）；删除 SKU（`removeSku` 与 update 缺省删除）时同步清理引用它的 `CartItem`。

- [ ] **Step 1: 写失败测试**

`apps/api/test/m2-handoff-fixes.e2e-spec.ts`：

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
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/m2-handoff-fixes.e2e-spec.ts`
Expected: 3 例 FAIL（removeSku 撞 FK Restrict → 500；update 替换后购物车引用失效；P2002 → 500）。

- [ ] **Step 3: 实现**

`packages/shared/src/errors.ts` 在 `SKU_CODE_TAKEN` 后追加：

```ts
  ADDRESS_NOT_FOUND: 'ADDRESS_NOT_FOUND',
  CART_EMPTY: 'CART_EMPTY',
  CART_ITEM_NOT_FOUND: 'CART_ITEM_NOT_FOUND',
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND',
  ORDER_ILLEGAL_TRANSITION: 'ORDER_ILLEGAL_TRANSITION',
  INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
  SKU_UNAVAILABLE: 'SKU_UNAVAILABLE',
```

`packages/shared/src/locales/zh-CN.ts` errors 段追加（en-US 同键）：

```ts
    ADDRESS_NOT_FOUND: '收货地址不存在', CART_EMPTY: '购物车是空的', CART_ITEM_NOT_FOUND: '购物车条目不存在',
    ORDER_NOT_FOUND: '订单不存在', ORDER_ILLEGAL_TRANSITION: '订单状态不允许该操作',
    INSUFFICIENT_STOCK: '库存不足', SKU_UNAVAILABLE: '该规格已下架或不可售',
```

```ts
// en-US
    ADDRESS_NOT_FOUND: 'Address not found', CART_EMPTY: 'Cart is empty', CART_ITEM_NOT_FOUND: 'Cart item not found',
    ORDER_NOT_FOUND: 'Order not found', ORDER_ILLEGAL_TRANSITION: 'Order status does not allow this action',
    INSUFFICIENT_STOCK: 'Insufficient stock', SKU_UNAVAILABLE: 'SKU unavailable',
```

`packages/shared/src/schemas/product.ts` 的 `createProductSchema`/`productPatchBase` 中 skus 条目改为（新增 `skuInputWithIdSchema`，update 用它）：

```ts
export const skuInputWithIdSchema = skuInputSchema.extend({ id: z.string().optional() });
export type SkuInputWithId = z.infer<typeof skuInputWithIdSchema>;
```

并把 `productPatchBase` 的 `skus: z.array(skuInputSchema).min(1)` 改为 `skus: z.array(skuInputWithIdSchema).min(1)`。

`apps/api/src/catalog/products.service.ts` 改造两处：

```ts
  async update(id: string, input: UpdateProductInput): Promise<ProductPublic> {
    await this.requireProduct(id);
    if (input.categoryId) await this.requireCategory(input.categoryId);
    const p = await this.prisma.$transaction(async (tx) => {
      if (input.skus) {
        const existing = await tx.productSku.findMany({ where: { productId: id }, select: { id: true } });
        const keepIds = input.skus.filter((s) => s.id).map((s) => s.id!);
        const deleteIds = existing.map((e) => e.id).filter((sid) => !keepIds.includes(sid));
        // 衔接约束 1/2：删行前清理购物车引用（CartItem.skuId FK=Restrict）
        if (deleteIds.length > 0) {
          await tx.cartItem.deleteMany({ where: { skuId: { in: deleteIds } } });
          await tx.productSku.deleteMany({ where: { id: { in: deleteIds } } });
        }
        for (const s of input.skus) {
          const { id: skuId, ...data } = s;
          if (skuId) {
            await tx.productSku.update({ where: { id: skuId }, data });
          } else {
            await tx.productSku.create({ data: { ...data, productId: id } });
          }
        }
      }
      if (input.images) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.productImage.createMany({ data: input.images.map((i) => ({ ...i, productId: id })) });
      }
      if (input.status === 'ON_SALE') {
        const skus = await tx.productSku.findMany({ where: { productId: id } });
        assertSellable(skus);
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
    }).catch((e) => rethrowSkuCodeTaken(e));
    return this.toPublic(p);
  }

  async removeSku(productId: string, skuId: string): Promise<void> {
    const p = await this.requireProduct(productId);
    await this.requireSku(productId, skuId);
    if (p.skus.length <= 1) {
      throw new ConflictException({ code: ErrorCodes.LAST_SKU, message: 'Keep at least one SKU' });
    }
    await this.prisma.$transaction(async (tx) => {
      // 衔接约束 2：清理购物车引用后删除，不阻塞管理员
      await tx.cartItem.deleteMany({ where: { skuId } });
      await tx.productSku.delete({ where: { id: skuId } });
    });
  }
```

> `update()` 的 catch 移到 `.$transaction(...).catch(...)`（P2002 可能来自事务内的 create/update，衔接约束 3）。`addSku`/`updateSku` 已有映射不动。

`apps/api/src/catalog/categories.service.ts` 的 `requireParent` 环检测去掉跳数上限：

```ts
    const seen = new Set<string>();
    let cursor: string | null = parent.parentId;
    while (cursor !== null) {
      if (cursor === selfId) {
        throw new BadRequestException({ code: ErrorCodes.INVALID_STATE, message: 'Parent cycle detected' });
      }
      if (seen.has(cursor)) break; // 数据层已有环（脏数据），不再上行，防死循环
      seen.add(cursor);
      const next: Category | null = await this.repo.findById(cursor);
      cursor = next ? next.parentId : null;
    }
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared build; pnpm --filter @gm/api exec vitest run`
Expected: 3 新用例 PASS，全量不回归（53 + 3 = 56）。

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/api/src apps/api/test/m2-handoff-fixes.e2e-spec.ts
git commit -m "feat(api): order-flow error codes and m2 catalog hand-off fixes"
```

---

### Task 2: 收货地址 CRUD

**Files:**
- Create: `packages/shared/src/schemas/address.ts`, `apps/api/src/addresses/addresses.module.ts`, `apps/api/src/addresses/addresses.service.ts`, `apps/api/src/addresses/addresses.controller.ts`
- Modify: `packages/shared/src/index.ts`, `apps/api/src/app.module.ts`
- Test: `apps/api/test/addresses.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `ADDRESS_NOT_FOUND`；全局守卫（不加 `@Public` 即需登录）
- Produces（Task 5 依赖）:
  - shared: `createAddressSchema`（`{ receiverName, phone, province, city, district, detail, isDefault? }`，各字符串 min(1) max(100)，phone 6-20 位）、`updateAddressSchema`（partial + 非空 refine，无默认值变体重建——沿用 M2 教训）、`AddressPublic`（`{ id, receiverName, phone, province, city, district, detail, isDefault }`）
  - `AddressesService.list(userId)` / `create(userId, input)` / `update(userId, id, input)` / `remove(userId, id)`
  - HTTP：`GET /api/addresses`→200 列表（isDefault 置顶）、`POST`→201、`PATCH /:id`→200、`DELETE /:id`→204；非本人资源 → 404 `ADDRESS_NOT_FOUND`
  - 默认地址规则：`isDefault: true` 时把该用户其他地址置 false（事务）；删除当前默认后不自动补默认（前端可提示）

- [ ] **Step 1: 写失败测试**

`apps/api/test/addresses.e2e-spec.ts`：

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

describe('addresses', () => {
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

  async function userToken(email: string): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email, password: 'longenough1', name: 'U' });
    return res.body.accessToken as string;
  }
  const auth = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);
  const addr = { receiverName: '张三', phone: '13800138000', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号' };

  it('游客 401；登录后 CRUD 全链路', async () => {
    expect((await request(app.getHttpServer()).get('/api/addresses')).status).toBe(401);
    const token = await userToken('a@b.com');

    const created = await auth(request(app.getHttpServer()).post('/api/addresses'), token).send({ ...addr, isDefault: true });
    expect(created.status).toBe(201);
    expect(created.body.isDefault).toBe(true);

    const second = await auth(request(app.getHttpServer()).post('/api/addresses'), token)
      .send({ ...addr, receiverName: '李四', isDefault: true });
    expect(second.status).toBe(201);
    // 默认地址唯一
    const list = await auth(request(app.getHttpServer()).get('/api/addresses'), token);
    expect(list.body.filter((a: { isDefault: boolean }) => a.isDefault)).toHaveLength(1);
    expect(list.body.find((a: { isDefault: boolean }) => a.isDefault).receiverName).toBe('李四');

    const patched = await auth(request(app.getHttpServer()).patch(`/api/addresses/${created.body.id}`), token)
      .send({ phone: '13900139000' });
    expect(patched.status).toBe(200);
    expect(patched.body.phone).toBe('13900139000');

    const removed = await auth(request(app.getHttpServer()).delete(`/api/addresses/${created.body.id}`), token);
    expect(removed.status).toBe(204);
    expect((await auth(request(app.getHttpServer()).get('/api/addresses'), token)).body).toHaveLength(1);
  });

  it('他人地址 404；空 PATCH 400', async () => {
    const t1 = await userToken('a@b.com');
    const t2 = await userToken('b@b.com');
    const created = await auth(request(app.getHttpServer()).post('/api/addresses'), t1).send(addr);
    expect((await auth(request(app.getHttpServer()).patch(`/api/addresses/${created.body.id}`), t2).send({ phone: '13900139000' })).status).toBe(404);
    expect((await auth(request(app.getHttpServer()).delete(`/api/addresses/${created.body.id}`), t2)).status).toBe(404);
    const empty = await auth(request(app.getHttpServer()).patch(`/api/addresses/${created.body.id}`), t1).send({});
    expect(empty.status).toBe(400);
    expect(empty.body.code).toBe(ErrorCodes.VALIDATION_FAILED);
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/addresses.e2e-spec.ts`
Expected: FAIL（404 路由）。

- [ ] **Step 3: 实现**

`packages/shared/src/schemas/address.ts`：

```ts
import { z } from 'zod';

export const createAddressSchema = z.object({
  receiverName: z.string().min(1).max(100),
  phone: z.string().min(6).max(20),
  province: z.string().min(1).max(100),
  city: z.string().min(1).max(100),
  district: z.string().min(1).max(100),
  detail: z.string().min(1).max(200),
  isDefault: z.boolean().default(false),
});
export type CreateAddressInput = z.infer<typeof createAddressSchema>;

// 无默认值变体重建再 partial（default 在 partial 后仍填充——M2 教训）
export const updateAddressSchema = z
  .object({
    receiverName: z.string().min(1).max(100),
    phone: z.string().min(6).max(20),
    province: z.string().min(1).max(100),
    city: z.string().min(1).max(100),
    district: z.string().min(1).max(100),
    detail: z.string().min(1).max(200),
    isDefault: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;

export interface AddressPublic {
  id: string;
  receiverName: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  detail: string;
  isDefault: boolean;
}
```

`packages/shared/src/index.ts` 追加 `export * from './schemas/address.js';`

`apps/api/src/addresses/addresses.service.ts`：

```ts
import { Injectable, NotFoundException } from '@nestjs/common';
import type { AddressPublic, CreateAddressInput, UpdateAddressInput } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Address } from '../generated/prisma/client.js';

function toPublic(a: Address): AddressPublic {
  return {
    id: a.id,
    receiverName: a.receiverName,
    phone: a.phone,
    province: a.province,
    city: a.city,
    district: a.district,
    detail: a.detail,
    isDefault: a.isDefault,
  };
}

@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<AddressPublic[]> {
    const rows = await this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
    });
    return rows.map(toPublic);
  }

  async create(userId: string, input: CreateAddressInput): Promise<AddressPublic> {
    const a = await this.prisma.$transaction(async (tx) => {
      if (input.isDefault) {
        await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      }
      return tx.address.create({ data: { ...input, userId } });
    });
    return toPublic(a);
  }

  async update(userId: string, id: string, input: UpdateAddressInput): Promise<AddressPublic> {
    const a = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.address.findFirst({ where: { id, userId } });
      if (!existing) throw this.notFound();
      if (input.isDefault === true) {
        await tx.address.updateMany({ where: { userId, isDefault: true, id: { not: id } }, data: { isDefault: false } });
      }
      return tx.address.update({ where: { id }, data: input });
    });
    return toPublic(a);
  }

  async remove(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.address.findFirst({ where: { id, userId } });
    if (!existing) throw this.notFound();
    await this.prisma.address.delete({ where: { id } });
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: ErrorCodes.ADDRESS_NOT_FOUND, message: 'Address not found' });
  }
}
```

`apps/api/src/addresses/addresses.controller.ts`：

```ts
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
import type { CreateAddressInput, UpdateAddressInput } from '@gm/shared';
import { createAddressSchema, updateAddressSchema } from '@gm/shared';
import type { Request } from 'express';
import { AddressesService } from './addresses.service.js';

@Controller('addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  list(@Req() req: Request & { user: { id: string } }) {
    return this.addresses.list(req.user.id);
  }

  @Post()
  create(@Req() req: Request & { user: { id: string } }, @Body({ schema: createAddressSchema }) body: CreateAddressInput) {
    return this.addresses.create(req.user.id, body);
  }

  @Patch(':id')
  update(@Req() req: Request & { user: { id: string } }, @Param('id') id: string, @Body({ schema: updateAddressSchema }) body: UpdateAddressInput) {
    return this.addresses.update(req.user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: Request & { user: { id: string } }, @Param('id') id: string): Promise<void> {
    return this.addresses.remove(req.user.id, id);
  }
}
```

> 取当前用户：M1 起控制器可用 `@CurrentUser('id')`（包装饰器）；如与 `@Body` 混用有类型摩擦，按上例用 `@Req()` + `request.user`（包守卫镜像的字段），二者皆可，选一种全文件统一。

`apps/api/src/addresses/addresses.module.ts`：

```ts
import { Module } from '@nestjs/common';
import { AddressesService } from './addresses.service.js';
import { AddressesController } from './addresses.controller.js';

@Module({ providers: [AddressesService], controllers: [AddressesController], exports: [AddressesService] })
export class AddressesModule {}
```

`apps/api/src/app.module.ts` imports 追加 `AddressesModule`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared build; pnpm --filter @gm/api exec vitest run`
Expected: 2 新用例 PASS，全量不回归（56 + 2 = 58）。

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/api/src apps/api/test/addresses.e2e-spec.ts
git commit -m "feat(api): shipping address crud for buyer"
```

---

### Task 3: 购物车 API

**Files:**
- Create: `packages/shared/src/schemas/cart.ts`, `apps/api/src/cart/cart.module.ts`, `apps/api/src/cart/cart.service.ts`, `apps/api/src/cart/cart.controller.ts`
- Modify: `packages/shared/src/index.ts`, `apps/api/src/app.module.ts`
- Test: `apps/api/test/cart.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `CART_ITEM_NOT_FOUND`/`SKU_UNAVAILABLE`/`INSUFFICIENT_STOCK`；`ProductSku`/`Product` 表
- Produces（Task 5 依赖）:
  - shared: `addItemSchema`（`{ skuId, quantity: int 1..99 }`）、`updateItemSchema`（`{ quantity: int 1..99 }`）、`CartItemPublic`（`{ id, skuId, quantity, specName, price, stock, productId, nameI18n, imageUrl }`）、`CartPublic`（`{ items: CartItemPublic[], totalAmount }`）
  - `CartService.getCart(userId)` / `addItem(userId, input)` / `updateItem(userId, itemId, quantity)` / `removeItem(userId, itemId)`
  - HTTP：`GET /api/cart`→200 `CartPublic`；`POST /api/cart/items`→201 `CartPublic`（同 sku 再加则数量累加）；`PATCH /api/cart/items/:id`→200 `CartPublic`；`DELETE /api/cart/items/:id`→204
  - 校验：SKU 不存在或商品非 `ON_SALE` → 400 `SKU_UNAVAILABLE`；加购/改量后总数量 > SKU 库存 → 400 `INSUFFICIENT_STOCK`；条目不存在/非本人 → 404 `CART_ITEM_NOT_FOUND`

- [ ] **Step 1: 写失败测试**

`apps/api/test/cart.e2e-spec.ts`：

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
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/cart.e2e-spec.ts`
Expected: FAIL（404 路由）。

- [ ] **Step 3: 实现**

`packages/shared/src/schemas/cart.ts`：

```ts
import { z } from 'zod';
import { I18nTextSchema } from './common.js';

export const addItemSchema = z.object({
  skuId: z.string().min(1),
  quantity: z.number().int().min(1).max(99),
});
export type AddItemInput = z.infer<typeof addItemSchema>;

export const updateItemSchema = z.object({
  quantity: z.number().int().min(1).max(99),
});
export type UpdateItemInput = z.infer<typeof updateItemSchema>;

export interface CartItemPublic {
  id: string;
  skuId: string;
  quantity: number;
  specName: string;
  price: number;
  stock: number;
  productId: string;
  nameI18n: { zh: string; en: string };
  imageUrl: string | null;
}

export interface CartPublic {
  items: CartItemPublic[];
  totalAmount: number;
}
```

`packages/shared/src/index.ts` 追加 `export * from './schemas/cart.js';`

`apps/api/src/cart/cart.service.ts`：

```ts
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { AddItemInput, CartItemPublic, CartPublic, UpdateItemInput } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

const ITEM_INCLUDE = {
  sku: { include: { product: { include: { images: { orderBy: { sort: 'asc' as const } } } } } },
} satisfies Prisma.CartItemInclude;

type ItemRow = Prisma.CartItemGetPayload<{ include: typeof ITEM_INCLUDE }>;

function toItemPublic(row: ItemRow): CartItemPublic {
  const product = row.sku.product;
  return {
    id: row.id,
    skuId: row.skuId,
    quantity: row.quantity,
    specName: row.sku.specName,
    price: Number(row.sku.price),
    stock: row.sku.stock,
    productId: product.id,
    nameI18n: product.nameI18n as unknown as { zh: string; en: string },
    imageUrl: product.images[0]?.url ?? null,
  };
}

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async getCart(userId: string): Promise<CartPublic> {
    return this.loadCart(userId);
  }

  async addItem(userId: string, input: AddItemInput): Promise<CartPublic> {
    const sku = await this.prisma.productSku.findUnique({
      where: { id: input.skuId },
      include: { product: { select: { status: true } } },
    });
    if (!sku || sku.product.status !== 'ON_SALE') {
      throw new BadRequestException({ code: ErrorCodes.SKU_UNAVAILABLE, message: 'SKU unavailable' });
    }
    const cart = await this.prisma.cart.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
    const existing = await this.prisma.cartItem.findUnique({
      where: { cartId_skuId: { cartId: cart.id, skuId: input.skuId } },
    });
    const newQty = (existing?.quantity ?? 0) + input.quantity;
    this.assertStock(sku.stock, newQty);
    if (existing) {
      await this.prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: newQty } });
    } else {
      await this.prisma.cartItem.create({ data: { cartId: cart.id, skuId: input.skuId, quantity: input.quantity } });
    }
    return this.loadCart(userId);
  }

  async updateItem(userId: string, itemId: string, input: UpdateItemInput): Promise<CartPublic> {
    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cart: { userId } },
      include: { sku: { select: { stock: true } } },
    });
    if (!item) throw this.itemNotFound();
    this.assertStock(item.sku.stock, input.quantity);
    await this.prisma.cartItem.update({ where: { id: itemId }, data: { quantity: input.quantity } });
    return this.loadCart(userId);
  }

  async removeItem(userId: string, itemId: string): Promise<void> {
    const item = await this.prisma.cartItem.findFirst({ where: { id: itemId, cart: { userId } } });
    if (!item) throw this.itemNotFound();
    await this.prisma.cartItem.delete({ where: { id: itemId } });
  }

  private async loadCart(userId: string): Promise<CartPublic> {
    const items = await this.prisma.cartItem.findMany({
      where: { cart: { userId } },
      include: ITEM_INCLUDE,
      orderBy: { id: 'asc' },
    });
    const mapped = items.map(toItemPublic);
    return { items: mapped, totalAmount: mapped.reduce((sum, i) => sum + i.price * i.quantity, 0) };
  }

  private assertStock(stock: number, quantity: number): void {
    if (quantity > stock) {
      throw new BadRequestException({ code: ErrorCodes.INSUFFICIENT_STOCK, message: 'Insufficient stock' });
    }
  }

  private itemNotFound(): NotFoundException {
    return new NotFoundException({ code: ErrorCodes.CART_ITEM_NOT_FOUND, message: 'Cart item not found' });
  }
}
```

`apps/api/src/cart/cart.controller.ts`：

```ts
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
import type { AddItemInput, UpdateItemInput } from '@gm/shared';
import { addItemSchema, updateItemSchema } from '@gm/shared';
import type { Request } from 'express';
import { CartService } from './cart.service.js';

interface AuthedRequest extends Request {
  user: { id: string };
}

@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  get(@Req() req: AuthedRequest) {
    return this.cart.getCart(req.user.id);
  }

  @Post('items')
  add(@Req() req: AuthedRequest, @Body({ schema: addItemSchema }) body: AddItemInput) {
    return this.cart.addItem(req.user.id, body);
  }

  @Patch('items/:id')
  update(@Req() req: AuthedRequest, @Param('id') id: string, @Body({ schema: updateItemSchema }) body: UpdateItemInput) {
    return this.cart.updateItem(req.user.id, id, body);
  }

  @Delete('items/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: AuthedRequest, @Param('id') id: string): Promise<void> {
    return this.cart.removeItem(req.user.id, id);
  }
}
```

`apps/api/src/cart/cart.module.ts`：

```ts
import { Module } from '@nestjs/common';
import { CartService } from './cart.service.js';
import { CartController } from './cart.controller.js';

@Module({ providers: [CartService], controllers: [CartController], exports: [CartService] })
export class CartModule {}
```

`apps/api/src/app.module.ts` imports 追加 `CartModule`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared build; pnpm --filter @gm/api exec vitest run`
Expected: 2 新用例 PASS，全量不回归（58 + 2 = 60）。

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/api/src apps/api/test/cart.e2e-spec.ts
git commit -m "feat(api): login-only cart with stock checks"
```

---

### Task 4: OrderStateMachine（白名单迁移 + 状态历史）

**Files:**
- Create: `packages/shared/src/schemas/order.ts`（仅本任务需要的状态常量/迁移相关部分先行；DTO 形状在 Task 5/6 补全——见 Produces）、`apps/api/src/orders/order-state-machine.ts`, `apps/api/src/orders/orders.module.ts`（本任务先注册状态机）
- Modify: `packages/shared/src/index.ts`
- Test: `apps/api/test/order-state-machine.spec.ts`

**Interfaces:**
- Consumes: Task 1 的 `ORDER_ILLEGAL_TRANSITION`；`Order`/`OrderStatusHistory` 表
- Produces（Task 5/6/7、M4、M5 依赖精确签名）:
  - shared：`ORDER_STATUSES = ['PENDING_PAYMENT','PAID','SHIPPED','COMPLETED','CANCELLED','REFUNDING','REFUNDED'] as const`、`type OrderStatus = (typeof ORDER_STATUSES)[number]`、`ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]>`（白名单表，导出供测试与文档引用）
  - `OrderStateMachine.transition(tx, order, to, operator, note?): Promise<Order>`——非法迁移抛 `ConflictException({ code: ORDER_ILLEGAL_TRANSITION })`；合法迁移更新 status + 时间戳（`PAID→paidAt`、`SHIPPED→shippedAt`、`COMPLETED→completedAt`，取 `new Date()`）并插入 `OrderStatusHistory`，返回更新后的 Order
  - `tx` 类型：`Prisma.TransactionClient`

- [ ] **Step 1: 写失败测试**

`apps/api/test/order-state-machine.spec.ts`：

```ts
import { ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorCodes, ORDER_TRANSITIONS, type OrderStatus } from '@gm/shared';
import { OrderStateMachine } from '../src/orders/order-state-machine.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient, Order } from '../src/generated/prisma/client.js';

describe('OrderStateMachine', () => {
  const prisma: PrismaClient = createTestPrisma();
  let sm: OrderStateMachine;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      providers: [OrderStateMachine, { provide: PrismaService, useValue: prisma }],
    }).compile();
    sm = mod.get(OrderStateMachine);
  });
  afterAll(() => prisma.$disconnect());

  async function makeOrder(status: OrderStatus): Promise<Order> {
    return prisma.order.create({
      data: {
        orderNo: `GM-TEST-${Math.random().toString(36).slice(2, 10)}`,
        userId: 'user-x',
        addressSnapshot: {},
        totalAmount: 100,
        status,
      },
    });
  }

  it('白名单与 spec §6 一致', () => {
    expect(ORDER_TRANSITIONS.PENDING_PAYMENT).toEqual(['PAID', 'CANCELLED']);
    expect(ORDER_TRANSITIONS.PAID).toEqual(['SHIPPED']);
    expect(ORDER_TRANSITIONS.SHIPPED).toEqual(['COMPLETED']);
    expect(ORDER_TRANSITIONS.COMPLETED).toEqual([]);
    expect(ORDER_TRANSITIONS.CANCELLED).toEqual([]);
    expect(ORDER_TRANSITIONS.REFUNDING).toEqual([]);
    expect(ORDER_TRANSITIONS.REFUNDED).toEqual([]);
  });

  it('合法迁移：写 history + 盖时间戳', async () => {
    const o = await makeOrder('PENDING_PAYMENT');
    const paid = await prisma.$transaction((tx) => sm.transition(tx, o, 'PAID', 'SYSTEM', 'payment callback'));
    expect(paid.status).toBe('PAID');
    expect(paid.paidAt).toBeInstanceOf(Date);

    const shipped = await prisma.$transaction((tx) =>
      sm.transition(tx, { ...paid, status: 'PAID' }, 'SHIPPED', 'ADMIN', 'SF123'),
    );
    expect(shipped.status).toBe('SHIPPED');
    expect(shipped.shippedAt).toBeInstanceOf(Date);

    const done = await prisma.$transaction((tx) =>
      sm.transition(tx, { ...shipped, status: 'SHIPPED' }, 'COMPLETED', 'USER'),
    );
    expect(done.completedAt).toBeInstanceOf(Date);

    const history = await prisma.orderStatusHistory.findMany({ where: { orderId: o.id }, orderBy: { createdAt: 'asc' } });
    expect(history.map((h) => [h.fromStatus, h.toStatus])).toEqual([
      ['PENDING_PAYMENT', 'PAID'],
      ['PAID', 'SHIPPED'],
      ['SHIPPED', 'COMPLETED'],
    ]);
  });

  it('取消迁移回传订单；非法迁移 409 且不写 history', async () => {
    const o = await makeOrder('PENDING_PAYMENT');
    const cancelled = await prisma.$transaction((tx) => sm.transition(tx, o, 'CANCELLED', 'USER'));
    expect(cancelled.status).toBe('CANCELLED');

    for (const [from, to] of [
      ['PENDING_PAYMENT', 'SHIPPED'],
      ['PENDING_PAYMENT', 'COMPLETED'],
      ['PAID', 'CANCELLED'],
      ['PAID', 'COMPLETED'],
      ['CANCELLED', 'PAID'],
      ['COMPLETED', 'SHIPPED'],
    ] as Array<[OrderStatus, OrderStatus]>) {
      const order = await makeOrder(from);
      await expect(prisma.$transaction((tx) => sm.transition(tx, order, to, 'USER'))).rejects.toMatchObject({
        response: { code: ErrorCodes.ORDER_ILLEGAL_TRANSITION },
      });
      expect(await prisma.orderStatusHistory.count({ where: { orderId: order.id } })).toBe(0);
    }
  });
});
```

> 测试里 `makeOrder` 直插 `userId: 'user-x'`——`Order.userId` 无外键约束（schema.prisma:144 仅 relation 无 onDelete），安全；若有外键则先建 user（实现时按实际 schema 校正，schema 显示无 FK）。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/order-state-machine.spec.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现**

`packages/shared/src/schemas/order.ts`（本任务先落状态部分）：

```ts
export const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PAID',
  'SHIPPED',
  'COMPLETED',
  'CANCELLED',
  'REFUNDING',
  'REFUNDED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** spec §6 白名单：非法迁移抛 ORDER_ILLEGAL_TRANSITION。REFUNDING/REFUNDED 二期，出边为空。 */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: ['PAID', 'CANCELLED'],
  PAID: ['SHIPPED'],
  SHIPPED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  REFUNDING: [],
  REFUNDED: [],
};
```

`packages/shared/src/index.ts` 追加 `export * from './schemas/order.js';`

`apps/api/src/orders/order-state-machine.ts`：

```ts
import { ConflictException, Injectable } from '@nestjs/common';
import { ErrorCodes, ORDER_TRANSITIONS, type OrderStatus } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Order, OrderOperator, Prisma } from '../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

@Injectable()
export class OrderStateMachine {
  constructor(private readonly prisma: PrismaService) {}

  /** 状态迁移单点：白名单校验 + 时间戳 + StatusHistory。事务内调用（传入 tx）。 */
  async transition(
    tx: Tx,
    order: Pick<Order, 'id' | 'status'>,
    to: OrderStatus,
    operator: OrderOperator,
    note?: string,
  ): Promise<Order> {
    if (!ORDER_TRANSITIONS[order.status].includes(to)) {
      throw new ConflictException({
        code: ErrorCodes.ORDER_ILLEGAL_TRANSITION,
        message: `Cannot transition from ${order.status} to ${to}`,
      });
    }
    const now = new Date();
    const data: Prisma.OrderUpdateInput = { status: to };
    if (to === 'PAID') data.paidAt = now;
    if (to === 'SHIPPED') data.shippedAt = now;
    if (to === 'COMPLETED') data.completedAt = now;
    const updated = await tx.order.update({ where: { id: order.id }, data });
    await tx.orderStatusHistory.create({
      data: { orderId: order.id, fromStatus: order.status, toStatus: to, operator, note },
    });
    return updated;
  }
}
```

`apps/api/src/orders/orders.module.ts`（本任务先注册状态机，Task 5/6/7 追加）：

```ts
import { Module } from '@nestjs/common';
import { OrderStateMachine } from './order-state-machine.js';

@Module({ providers: [OrderStateMachine], exports: [OrderStateMachine] })
export class OrdersModule {}
```

`apps/api/src/app.module.ts` imports 追加 `OrdersModule`。

> `constructor(private readonly prisma: PrismaService)` 暂未使用于 transition（tx 由调用方传入），但预留给 Task 5/6 的服务方法复用同一注入；若 lint 报未使用，实现时保留注入并加 `// used by OrdersService (Task 5/6)` 注释或由 OrdersService 直接注入本类即可（本模块随后导出）。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared build; pnpm --filter @gm/api exec vitest run`
Expected: 3 新用例 PASS（白名单形状、合法迁移 history+时间戳、非法迁移 409 且无 history），全量不回归（60 + 3 = 63）。

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/api/src apps/api/test/order-state-machine.spec.ts
git commit -m "feat(api): order state machine with whitelist transitions and history"
```

---

### Task 5: 订单创建 + 库存原子扣减

**Files:**
- Modify: `packages/shared/src/schemas/order.ts`, `packages/shared/src/index.ts`, `apps/api/src/orders/orders.module.ts`
- Create: `apps/api/src/orders/orders.service.ts`, `apps/api/src/orders/orders.controller.ts`, `apps/api/src/orders/mappers.ts`
- Test: `apps/api/test/orders.e2e-spec.ts`

**Interfaces:**
- Consumes: Task 4 的 `OrderStateMachine`/`ORDER_TRANSITIONS`；Task 1 的 `ADDRESS_NOT_FOUND`/`INSUFFICIENT_STOCK`/`SKU_UNAVAILABLE`；Task 3 的购物车数据（下单后清理）
- Produces（Task 6/7、M4/M5、前端依赖）:
  - shared：`createOrderSchema`（`{ addressId: string, items: [{ skuId, quantity: int 1..99 }] min(1) max(50) }`）、`OrderItemPublic`（`{ id, skuId, productId, productNameSnapshot, skuSpecSnapshot, priceSnapshot, quantity, imageUrlSnapshot }`）、`OrderDetail`（`{ id, orderNo, status, totalAmount, addressSnapshot, createdAt, paidAt, shippedAt, completedAt, cancelDeadline, items: OrderItemPublic[], history: OrderHistoryPublic[] }`）、`OrderHistoryPublic`（`{ id, fromStatus, toStatus, operator, note, createdAt }`）
  - `OrdersService.create(userId, input): Promise<OrderDetail>`
  - HTTP：`POST /api/orders`→201 `OrderDetail`
  - 行为：校验地址属于本人（否则 404 `ADDRESS_NOT_FOUND`）；逐 SKU 校验存在 + 商品 `ON_SALE`（否则 400 `SKU_UNAVAILABLE`）；事务内**条件原子递减**库存（不足 → 400 `INSUFFICIENT_STOCK` 全事务回滚）；写订单 + OrderItem 快照 + history（null→PENDING_PAYMENT，operator=USER）；`cancelDeadline = now + 30min`；`totalAmount` 服务端按 `priceSnapshot × quantity` 求和；成功后删除购物车中对应 sku 条目；`orderNo` 形如 `GM` + 时间戳 + 随机 4 位（unique，冲突重试一次）

- [ ] **Step 1: 写失败测试**

`apps/api/test/orders.e2e-spec.ts`（本任务先写创建部分；Task 6 追加取消/列表/详情用例）：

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
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/orders.e2e-spec.ts`
Expected: FAIL（POST /api/orders 404）。

- [ ] **Step 3: 实现**

`packages/shared/src/schemas/order.ts` 追加（Task 4 已有状态部分）：

```ts
import { z } from 'zod';

export const createOrderSchema = z.object({
  addressId: z.string().min(1),
  items: z
    .array(z.object({ skuId: z.string().min(1), quantity: z.number().int().min(1).max(99) }))
    .min(1)
    .max(50),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export interface OrderItemPublic {
  id: string;
  skuId: string;
  productId: string;
  productNameSnapshot: string;
  skuSpecSnapshot: string;
  priceSnapshot: number;
  quantity: number;
  imageUrlSnapshot: string | null;
}

export interface OrderHistoryPublic {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  operator: 'USER' | 'ADMIN' | 'SYSTEM';
  note: string | null;
  createdAt: string;
}

export interface OrderDetail {
  id: string;
  orderNo: string;
  status: OrderStatus;
  totalAmount: number;
  addressSnapshot: unknown;
  createdAt: string;
  paidAt: string | null;
  shippedAt: string | null;
  completedAt: string | null;
  cancelDeadline: string | null;
  items: OrderItemPublic[];
  history: OrderHistoryPublic[];
}

export interface OrderListItem {
  id: string;
  orderNo: string;
  status: OrderStatus;
  totalAmount: number;
  createdAt: string;
  items: OrderItemPublic[];
}

export const orderListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(ORDER_STATUSES).optional(),
});
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;
```

`apps/api/src/orders/mappers.ts`：

```ts
import type { OrderDetail, OrderHistoryPublic, OrderItemPublic, OrderListItem } from '@gm/shared';
import type { Order, OrderItem, OrderStatusHistory } from '../generated/prisma/client.js';

export function toItemPublic(i: OrderItem): OrderItemPublic {
  return {
    id: i.id,
    skuId: i.skuId,
    productId: i.productId,
    productNameSnapshot: i.productNameSnapshot,
    skuSpecSnapshot: i.skuSpecSnapshot,
    priceSnapshot: Number(i.priceSnapshot),
    quantity: i.quantity,
    imageUrlSnapshot: i.imageUrlSnapshot,
  };
}

export function toHistoryPublic(h: OrderStatusHistory): OrderHistoryPublic {
  return {
    id: h.id,
    fromStatus: h.fromStatus,
    toStatus: h.toStatus,
    operator: h.operator,
    note: h.note,
    createdAt: h.createdAt.toISOString(),
  };
}

type OrderFull = Order & { items: OrderItem[]; history: OrderStatusHistory[] };

export function toOrderDetail(o: OrderFull): OrderDetail {
  return {
    id: o.id,
    orderNo: o.orderNo,
    status: o.status,
    totalAmount: Number(o.totalAmount),
    addressSnapshot: o.addressSnapshot,
    createdAt: o.createdAt.toISOString(),
    paidAt: o.paidAt?.toISOString() ?? null,
    shippedAt: o.shippedAt?.toISOString() ?? null,
    completedAt: o.completedAt?.toISOString() ?? null,
    cancelDeadline: o.cancelDeadline?.toISOString() ?? null,
    items: o.items.map(toItemPublic),
    history: [...o.history].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map(toHistoryPublic),
  };
}

export function toOrderListItem(o: OrderFull): OrderListItem {
  return {
    id: o.id,
    orderNo: o.orderNo,
    status: o.status,
    totalAmount: Number(o.totalAmount),
    createdAt: o.createdAt.toISOString(),
    items: o.items.map(toItemPublic),
  };
}
```

> 快照 `productNameSnapshot` 取 `nameI18n.zh`（schema 为 String 单值）。

`apps/api/src/orders/orders.service.ts`（本任务只实现 create；Task 6 补其余方法）：

```ts
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateOrderInput, OrderDetail } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrderStateMachine } from './order-state-machine.js';
import { toOrderDetail } from './mappers.js';

const ORDER_CANCEL_MINUTES = 30;

function newOrderNo(): string {
  return `GM${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: OrderStateMachine,
  ) {}

  async create(userId: string, input: CreateOrderInput): Promise<OrderDetail> {
    const address = await this.prisma.address.findFirst({ where: { id: input.addressId, userId } });
    if (!address) {
      throw new NotFoundException({ code: ErrorCodes.ADDRESS_NOT_FOUND, message: 'Address not found' });
    }
    const order = await this.prisma.$transaction(async (tx) => {
      const skuIds = [...new Set(input.items.map((i) => i.skuId))];
      const skus = await tx.productSku.findMany({
        where: { id: { in: skuIds } },
        include: { product: { include: { images: { orderBy: { sort: 'asc' } } } } },
      });
      const byId = new Map(skus.map((s) => [s.id, s]));
      let total = 0;
      const itemData = input.items.map((i) => {
        const sku = byId.get(i.skuId);
        if (!sku || sku.product.status !== 'ON_SALE') {
          throw new BadRequestException({ code: ErrorCodes.SKU_UNAVAILABLE, message: `SKU ${i.skuId} unavailable` });
        }
        total += Number(sku.price) * i.quantity;
        return {
          skuId: sku.id,
          productId: sku.productId,
          productNameSnapshot: (sku.product.nameI18n as unknown as { zh: string }).zh,
          skuSpecSnapshot: sku.specName,
          priceSnapshot: sku.price,
          quantity: i.quantity,
          imageUrlSnapshot: sku.product.images[0]?.url ?? null,
        };
      });
      // 库存条件原子递减：不足即抛，事务回滚
      for (const i of input.items) {
        const res = await tx.productSku.updateMany({
          where: { id: i.skuId, stock: { gte: i.quantity } },
          data: { stock: { decrement: i.quantity } },
        });
        if (res.count !== 1) {
          throw new BadRequestException({ code: ErrorCodes.INSUFFICIENT_STOCK, message: `Insufficient stock for ${i.skuId}` });
        }
      }
      const created = await tx.order.create({
        data: {
          orderNo: newOrderNo(),
          userId,
          addressSnapshot: address as unknown as object,
          totalAmount: total,
          status: 'PENDING_PAYMENT',
          cancelDeadline: new Date(Date.now() + ORDER_CANCEL_MINUTES * 60_000),
          items: { create: itemData },
        },
        include: { items: true, history: true },
      });
      // 初始态 history 直接插入（transition 不接受同状态迁移；fromStatus 为 null 是创建而非迁移）
      await tx.orderStatusHistory.create({
        data: { orderId: created.id, fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'USER', note: 'order created' },
      });
      // 下单成功清理购物车对应条目
      await tx.cartItem.deleteMany({ where: { cart: { userId }, skuId: { in: skuIds } } });
      return tx.order.findUniqueOrThrow({ where: { id: created.id }, include: { items: true, history: true } });
    });
    return toOrderDetail(order);
  }
}
```

`apps/api/src/orders/orders.controller.ts`：

```ts
import { Body, Controller, Post, Req } from '@nestjs/common';
import type { CreateOrderInput } from '@gm/shared';
import { createOrderSchema } from '@gm/shared';
import type { Request } from 'express';
import { OrdersService } from './orders.service.js';

interface AuthedRequest extends Request {
  user: { id: string };
}

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  create(@Req() req: AuthedRequest, @Body({ schema: createOrderSchema }) body: CreateOrderInput) {
    return this.orders.create(req.user.id, body);
  }
}
```

`apps/api/src/orders/orders.module.ts` 追加 `OrdersService`、`OrdersController`（providers/controllers）并导出 `OrdersService`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared build; pnpm --filter @gm/api exec vitest run`
Expected: 3 新用例 PASS，全量不回归（63 + 3 = 66）。

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/api/src apps/api/test/orders.e2e-spec.ts
git commit -m "feat(api): order creation with atomic stock deduction and snapshots"
```

---

### Task 6: 订单列表/详情/取消/确认收货

**Files:**
- Modify: `apps/api/src/orders/orders.service.ts`, `apps/api/src/orders/orders.controller.ts`, `apps/api/test/orders.e2e-spec.ts`
- （无新文件；shared 的 `orderListQuerySchema`/`OrderListItem` 已在 Task 5 落好）

**Interfaces:**
- Consumes: Task 5 的 `OrdersService.create`/mappers；Task 4 的 `OrderStateMachine`
- Produces:
  - `OrdersService.list(userId, q): Promise<{ items: OrderListItem[]; total: number; page: number; limit: number }>`、`detail(userId, orderId): Promise<OrderDetail>`、`cancel(userId, orderId): Promise<OrderDetail>`、`confirmReceipt(userId, orderId): Promise<OrderDetail>`
  - HTTP：`GET /api/orders`→200（page/limit/status 过滤）、`GET /api/orders/:id`→200、`POST /api/orders/:id/cancel`→200、`POST /api/orders/:id/confirm-receipt`→200；他人订单 → 404 `ORDER_NOT_FOUND`；非法状态操作 → 409 `ORDER_ILLEGAL_TRANSITION`
  - 行为：`cancel` 仅 `PENDING_PAYMENT`（USER），事务内 `transition → CANCELLED` + **按 OrderItem 回滚库存**（increment）；`confirmReceipt` 仅 `SHIPPED`（USER，迁移 `→ COMPLETED`）

- [ ] **Step 1: 写失败测试（追加到 orders.e2e-spec.ts）**

```ts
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

    // 模拟 M5 发货（直改状态走状态机不便，直接写库到 SHIPPED 供本测试）
    await prisma.order.update({ where: { id: orderId }, data: { status: 'SHIPPED', shippedAt: new Date() } });
    const done = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/confirm-receipt`), token);
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('COMPLETED');

    // 他人订单 404
    const other = await userToken('b@b.com');
    expect((await auth(request(app.getHttpServer()).get(`/api/orders/${orderId}`), other)).status).toBe(404);
    expect((await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/cancel`), other)).status).toBe(404);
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
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/orders.e2e-spec.ts`
Expected: 新增 3 例 FAIL（路由 404）。

- [ ] **Step 3: 实现**

`apps/api/src/orders/orders.service.ts` 追加方法：

```ts
  async list(userId: string, q: OrderListQuery): Promise<{ items: OrderListItem[]; total: number; page: number; limit: number }> {
    const where = { userId, ...(q.status ? { status: q.status } : {}) };
    const total = await this.prisma.order.count({ where });
    const rows = await this.prisma.order.findMany({
      where,
      include: { items: true, history: true },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    });
    return { items: rows.map(toOrderListItem), total, page: q.page, limit: q.limit };
  }

  async detail(userId: string, orderId: string): Promise<OrderDetail> {
    return toOrderDetail(await this.requireOwnOrder(userId, orderId));
  }

  async cancel(userId: string, orderId: string): Promise<OrderDetail> {
    const order = await this.requireOwnOrder(userId, orderId);
    const updated = await this.prisma.$transaction(async (tx) => {
      const cancelled = await this.stateMachine.transition(tx, order, 'CANCELLED', 'USER', 'user cancelled');
      // 回滚库存
      for (const item of order.items) {
        await tx.productSku.update({
          where: { id: item.skuId },
          data: { stock: { increment: item.quantity } },
          select: { id: true },
        });
      }
      return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, history: true } });
    });
    return toOrderDetail(updated);
  }

  async confirmReceipt(userId: string, orderId: string): Promise<OrderDetail> {
    const order = await this.requireOwnOrder(userId, orderId);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.stateMachine.transition(tx, order, 'COMPLETED', 'USER', 'confirmed receipt');
      return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, history: true } });
    });
    return toOrderDetail(updated);
  }

  private async requireOwnOrder(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { items: true, history: true },
    });
    if (!order) {
      throw new NotFoundException({ code: ErrorCodes.ORDER_NOT_FOUND, message: 'Order not found' });
    }
    return order;
  }
```

> 追加 imports：`OrderListQuery`、`OrderListItem` 类型与 `toOrderListItem`。`cancel` 的库存回滚用 `update` 而非 `updateMany`——SKU 必然存在（OrderItem 持有 skuId，Task 1 起删除 SKU 会清理购物车但订单快照不受影响；若 SKU 已被物理删除则 update 抛 P2025，属可接受的极端数据漂移，不映射）。

`apps/api/src/orders/orders.controller.ts` 追加：

```ts
  @Get()
  list(@Req() req: AuthedRequest, @Query({ schema: orderListQuerySchema }) q: OrderListQuery) {
    return this.orders.list(req.user.id, q);
  }

  @Get(':id')
  detail(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.orders.detail(req.user.id, id);
  }

  @Post(':id/cancel')
  cancel(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.orders.cancel(req.user.id, id);
  }

  @Post(':id/confirm-receipt')
  confirmReceipt(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.orders.confirmReceipt(req.user.id, id);
  }
```

追加 imports：`Get`、`Param`、`Query`、`orderListQuerySchema`、`OrderListQuery`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run`
Expected: 3 新用例 PASS，全量不回归（66 + 3 = 69）。

- [ ] **Step 5: Commit**

```bash
git add apps/api/src apps/api/test/orders.e2e-spec.ts
git commit -m "feat(api): order list detail cancel and confirm receipt"
```

---

### Task 7: 超时取消 + 自动完成扫描器（@nestjs/schedule）

**Files:**
- Create: `apps/api/src/orders/orders.scheduler.ts`
- Modify: `apps/api/src/orders/orders.module.ts`, `apps/api/src/app.module.ts`（`ScheduleModule.forRoot()`）
- Test: `apps/api/test/orders.scheduler.spec.ts`
- 依赖: `pnpm --filter @gm/api add @nestjs/schedule`（选支持 Nest 12 的当前稳定版）

**Interfaces:**
- Consumes: Task 4 的 `OrderStateMachine`、Task 5 的库存回滚逻辑（抽公共私有方法或直接在 scheduler 复用事务模式）
- Produces:
  - `OrdersScheduler.tick(): Promise<void>`——两段扫描：① `PENDING_PAYMENT` 且 `cancelDeadline <= now`（take 50，逐单事务取消 + 回滚库存，operator=`SYSTEM`，note=`timeout`）；② `SHIPPED` 且 `shippedAt <= now - 7 天`（take 50，迁移 `→ COMPLETED`，operator=`SYSTEM`，note=`auto completed`）
  - `@Cron('* * * * *')` 每分钟触发 `tick()`；单吞异常逐单 try/catch（记录日志不中断批）
  - 自动完成时间窗常量 `AUTO_COMPLETE_DAYS = 7`（spec §6）

- [ ] **Step 1: 写失败测试**

`apps/api/test/orders.scheduler.spec.ts`：

```ts
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OrdersScheduler } from '../src/orders/orders.scheduler.js';
import { OrderStateMachine } from '../src/orders/order-state-machine.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('OrdersScheduler', () => {
  const prisma: PrismaClient = createTestPrisma();
  let scheduler: OrdersScheduler;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      providers: [OrdersScheduler, OrderStateMachine, { provide: PrismaService, useValue: prisma }],
    }).compile();
    scheduler = mod.get(OrdersScheduler);
  });
  afterAll(() => prisma.$disconnect());

  it('超时取消：过期 PENDING_PAYMENT → CANCELLED + 回滚库存；未过期不动', async () => {
    await resetDb(prisma);
    await prisma.productSku.create({ data: { id: 'sku-1', productId: 'p1', specName: 'a', price: 10, stock: 5, skuCode: 'S-1' } });
    const expired = await prisma.order.create({
      data: {
        orderNo: 'GM-EXP-1', userId: 'user-x', addressSnapshot: {}, totalAmount: 10,
        status: 'PENDING_PAYMENT', cancelDeadline: new Date(Date.now() - 60_000),
        items: { create: [{ skuId: 'sku-1', productId: 'p1', productNameSnapshot: 'x', skuSpecSnapshot: 'a', priceSnapshot: 10, quantity: 2 }] },
      },
    });
    await prisma.productSku.update({ where: { id: 'sku-1' }, data: { stock: 3 } }); // 模拟下单已扣
    const alive = await prisma.order.create({
      data: {
        orderNo: 'GM-ALIVE-1', userId: 'user-x', addressSnapshot: {}, totalAmount: 10,
        status: 'PENDING_PAYMENT', cancelDeadline: new Date(Date.now() + 3_600_000),
      },
    });

    await scheduler.tick();

    const e = await prisma.order.findUniqueOrThrow({ where: { id: expired.id } });
    expect(e.status).toBe('CANCELLED');
    expect((await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-1' } })).stock).toBe(5); // 回滚
    expect((await prisma.order.findUniqueOrThrow({ where: { id: alive.id } })).status).toBe('PENDING_PAYMENT');
    const h = await prisma.orderStatusHistory.findFirst({ where: { orderId: expired.id }, orderBy: { createdAt: 'desc' } });
    expect(h).toMatchObject({ toStatus: 'CANCELLED', operator: 'SYSTEM', note: 'timeout' });
  });

  it('发货 7 天自动完成；6 天不动', async () => {
    await resetDb(prisma);
    const old = await prisma.order.create({
      data: {
        orderNo: 'GM-OLD-1', userId: 'user-x', addressSnapshot: {}, totalAmount: 10,
        status: 'SHIPPED', shippedAt: new Date(Date.now() - 8 * 24 * 3600_000),
      },
    });
    const fresh = await prisma.order.create({
      data: {
        orderNo: 'GM-NEW-1', userId: 'user-x', addressSnapshot: {}, totalAmount: 10,
        status: 'SHIPPED', shippedAt: new Date(Date.now() - 6 * 24 * 3600_000),
      },
    });

    await scheduler.tick();

    expect((await prisma.order.findUniqueOrThrow({ where: { id: old.id } })).status).toBe('COMPLETED');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: fresh.id } })).status).toBe('SHIPPED');
    const h = await prisma.orderStatusHistory.findFirst({ where: { orderId: old.id }, orderBy: { createdAt: 'desc' } });
    expect(h).toMatchObject({ toStatus: 'COMPLETED', operator: 'SYSTEM', note: 'auto completed' });
  });
});
```

> `ProductSku` 直插需要 `productId`——`ProductSku.productId` 有外键（schema.prisma:114-115），实现时先建 product 行再建 sku（测试骨架按此补一行 `prisma.product.create`）。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/orders.scheduler.spec.ts`
Expected: FAIL（模块不存在）。

- [ ] **Step 3: 实现**

`pnpm --filter @gm/api add @nestjs/schedule`（先装依赖）。

`apps/api/src/orders/orders.scheduler.ts`：

```ts
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrderStateMachine } from './order-state-machine.js';

const AUTO_COMPLETE_DAYS = 7;
const BATCH = 50;

@Injectable()
export class OrdersScheduler {
  private readonly logger = new Logger(OrdersScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: OrderStateMachine,
  ) {}

  @Cron('* * * * *')
  async tick(): Promise<void> {
    await this.cancelExpired();
    await this.autoComplete();
  }

  private async cancelExpired(): Promise<void> {
    const expired = await this.prisma.order.findMany({
      where: { status: 'PENDING_PAYMENT', cancelDeadline: { lte: new Date() } },
      include: { items: true },
      take: BATCH,
    });
    for (const order of expired) {
      try {
        await this.prisma.$transaction(async (tx) => {
          await this.stateMachine.transition(tx, order, 'CANCELLED', 'SYSTEM', 'timeout');
          for (const item of order.items) {
            await tx.productSku.update({
              where: { id: item.skuId },
              data: { stock: { increment: item.quantity } },
              select: { id: true },
            });
          }
        });
      } catch (e) {
        this.logger.error(`cancel expired order ${order.orderNo} failed: ${String(e)}`);
      }
    }
  }

  private async autoComplete(): Promise<void> {
    const cutoff = new Date(Date.now() - AUTO_COMPLETE_DAYS * 24 * 3600_000);
    const due = await this.prisma.order.findMany({
      where: { status: 'SHIPPED', shippedAt: { lte: cutoff } },
      take: BATCH,
    });
    for (const order of due) {
      try {
        await this.prisma.$transaction((tx) =>
          this.stateMachine.transition(tx, order, 'COMPLETED', 'SYSTEM', 'auto completed'),
        );
      } catch (e) {
        this.logger.error(`auto complete order ${order.orderNo} failed: ${String(e)}`);
      }
    }
  }
}
```

`apps/api/src/orders/orders.module.ts` providers 追加 `OrdersScheduler`。
`apps/api/src/app.module.ts`：`imports` 追加 `ScheduleModule.forRoot()`（从 `@nestjs/schedule` 导入）。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run`
Expected: 2 新用例 PASS，全量不回归（69 + 2 = 71）。

- [ ] **Step 5: Commit**

```bash
git add apps/api package.json pnpm-lock.yaml apps/api/test/orders.scheduler.spec.ts
git commit -m "feat(api): timeout cancel and auto-complete order scheduler"
```

---

### Task 8: Seed 演示订单 + README + 全量回归

**Files:**
- Modify: `apps/api/prisma/seed.ts`, `README.md`
- Test: 幂等验证（运行两遍）+ 全量回归即验收

**Interfaces:**
- Consumes: 全部前序任务
- Produces: seed 给 `demo@goodthings.market` 造 3 张演示订单（PENDING_PAYMENT / 已取消 / 已完成各一，含快照与 history，幂等判重用 `orderNo`）；README 增补「购物车/订单/地址 API」表 + 状态机说明

- [ ] **Step 1: 扩写 seed**

在目录种子之后追加（幂等：`orderNo` 存在则跳过）：

```ts
const DEMO_ORDERS = [
  { orderNo: 'GM-DEMO-PENDING', status: 'PENDING_PAYMENT' as const, sku: 'BD-C-18', qty: 1, note: '待付款演示单' },
  { orderNo: 'GM-DEMO-CANCELLED', status: 'CANCELLED' as const, sku: 'CD-2003', qty: 2, note: '已取消演示单（库存已回滚）' },
  { orderNo: 'GM-DEMO-COMPLETED', status: 'COMPLETED' as const, sku: 'HP-BLK', qty: 1, note: '已完成演示单' },
];

const demo = await users.findByEmail('demo@goodthings.market');
if (demo) {
  const addr = await prisma.address.upsert({
    where: { id: 'demo-addr-1' },
    update: {},
    create: {
      id: 'demo-addr-1', userId: demo.id, receiverName: '演示用户', phone: '13800138000',
      province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号', isDefault: true,
    },
  });
  for (const o of DEMO_ORDERS) {
    const exists = await prisma.order.findUnique({ where: { orderNo: o.orderNo } });
    if (exists) continue;
    const sku = await prisma.productSku.findUnique({ where: { skuCode: o.sku }, include: { product: true } });
    if (!sku) continue;
    const now = new Date();
    const terminal = o.status !== 'PENDING_PAYMENT';
    await prisma.order.create({
      data: {
        orderNo: o.orderNo, userId: demo.id, addressSnapshot: addr as unknown as object,
        totalAmount: Number(sku.price) * o.qty, status: o.status,
        cancelDeadline: terminal ? null : new Date(now.getTime() + 30 * 60_000),
        createdAt: new Date(now.getTime() - 3 * 24 * 3600_000),
        paidAt: o.status === 'COMPLETED' ? new Date(now.getTime() - 2 * 24 * 3600_000) : null,
        shippedAt: o.status === 'COMPLETED' ? new Date(now.getTime() - 1 * 24 * 3600_000) : null,
        completedAt: o.status === 'COMPLETED' ? now : null,
        items: {
          create: [{
            skuId: sku.id, productId: sku.productId,
            productNameSnapshot: (sku.product.nameI18n as unknown as { zh: string }).zh,
            skuSpecSnapshot: sku.specName, priceSnapshot: sku.price, quantity: o.qty,
            imageUrlSnapshot: null,
          }],
        },
        history: {
          create: [
            { fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'SYSTEM', note: 'seed' },
            ...(o.status === 'CANCELLED'
              ? [{ fromStatus: 'PENDING_PAYMENT' as const, toStatus: 'CANCELLED' as const, operator: 'SYSTEM' as const, note: o.note }]
              : []),
            ...(o.status === 'COMPLETED'
              ? [
                  { fromStatus: 'PENDING_PAYMENT' as const, toStatus: 'PAID' as const, operator: 'SYSTEM' as const, note: 'seed' },
                  { fromStatus: 'PAID' as const, toStatus: 'SHIPPED' as const, operator: 'ADMIN' as const, note: 'seed' },
                  { fromStatus: 'SHIPPED' as const, toStatus: 'COMPLETED' as const, operator: 'USER' as const, note: o.note },
                ]
              : []),
          ],
        },
      },
    });
    console.log(`[seed] 演示订单 ${o.orderNo} 创建`);
  }
}
```

> `ProductSku.skuCode` 判重与 M2 seed 一致；`createdAt` 显式指定为 3 天前（演示时间线）。实现时放在商品种子循环之后。

- [ ] **Step 2: README 增补**

在「目录 API」表之后追加：

```markdown
## 购物车 / 订单 / 地址 API（里程碑 3）

| 方法 | 路径 | 说明 | 成功响应 |
| --- | --- | --- | --- |
| GET/POST | /api/addresses | 收货地址列表/新增 | 200/201 |
| PATCH/DELETE | /api/addresses/:id | 改/删地址 | 200/204 |
| GET | /api/cart | 购物车（含合计） | 200 `CartPublic` |
| POST | /api/cart/items | 加购（同 SKU 累加） | 201 `CartPublic` |
| PATCH/DELETE | /api/cart/items/:id | 改数量/删除 | 200/204 |
| POST | /api/orders | 下单（扣库存 + 快照 + 清购物车） | 201 `OrderDetail` |
| GET | /api/orders | 我的订单（status 过滤） | 200 `{ items, total, page, limit }` |
| GET | /api/orders/:id | 订单详情（含状态时间线） | 200 `OrderDetail` |
| POST | /api/orders/:id/cancel | 取消（仅待付款，回滚库存） | 200 |
| POST | /api/orders/:id/confirm-receipt | 确认收货 | 200 |

订单状态机：`PENDING_PAYMENT → PAID → SHIPPED → COMPLETED`，`PENDING_PAYMENT → CANCELLED`（用户取消/30 分钟超时，回滚库存）；发货 7 天自动完成。非法迁移 → 409 `ORDER_ILLEGAL_TRANSITION`。
```

- [ ] **Step 3: seed 两遍验证幂等 + 全量回归**

Run:
```powershell
pnpm --filter @gm/api seed
pnpm --filter @gm/api seed
node "C:\Users\11611\AppData\Local\npm-global\node_modules\pnpm\bin\pnpm.mjs" test
```
Expected: 第一遍创建 3 张演示订单；第二遍全部跳过；全量绿（shared 7 + api ≈ 71）。

- [ ] **Step 4: Commit**

```bash
git add apps/api/prisma/seed.ts README.md
git commit -m "feat: demo orders seed and order api docs"
```

---

## Self-Review 记录

- **Spec 覆盖**（§6 + §4 相关表 + §14 里程碑 3）：状态机白名单/非法迁移/StatusHistory T4；库存下单扣减 + 原子条件递减 T5；取消回滚 T6/T7；cancelDeadline + 超时取消 T5/T7；发货 7 天自动完成 T7（用户确认收货 T6）；购物车登录态 T3（spec 无游客车）；地址管理 T2（下单前置）；PAID/SHIPPED 迁移的调用方（支付回调 M4、发货 M5）不在本里程碑——迁移本身已定义并单测（M4/M5 只调 `transition`）。已知 spec 缺口（记录不实现）：Order 表无物流单号字段（spec §11 页面有「快递单号」但 §4 数据模型没有）——M5 发货任务补 `trackingCompany`/`trackingNo` 迁移。
- **占位符扫描**：无 TBD/TODO；早期草稿中的负指令骨架与笔误防范注释已在定稿前直接替换为最终代码（初始态 history 直接插入 + `Number(o.totalAmount)`）。Task 7 测试骨架的 FK 提示（先建 product 再建 sku）为显式指令。
- **类型一致性**：`OrderStateMachine.transition(tx, order, to, operator, note?)`（T4 定义）被 T5/T7 调用签名一致；`ORDER_STATUSES`/`ORDER_TRANSITIONS`/`OrderStatus`（T4）被 T5 的 `orderListQuerySchema`、T6 的服务、T7 的迁移引用；`AddressPublic`（T2）与 `createOrderSchema.addressId`（T5）无字段耦合；`CartItemPublic`（T3）不被订单复用（订单只取 skuId/quantity）；错误码 7 个（T1）在 T2/T3/T5/T6 的抛出点逐一核对（ADDRESS_NOT_FOUND/CART_ITEM_NOT_FOUND/ORDER_NOT_FOUND/ORDER_ILLEGAL_TRANSITION/INSUFFICIENT_STOCK/SKU_UNAVAILABLE/CART_EMPTY——`CART_EMPTY` 保留给前端「空购物车结算」拦截，本批任务由 `createOrderSchema.items min(1)` 在 400 层拦截，码常量先建好防后续漂移）。
