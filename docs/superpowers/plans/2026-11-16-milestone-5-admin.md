# Milestone 5 (Admin): 管理后台全栈 + 发货流程 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付可用的管理后台（`/admin`）：ADMIN 角色守卫、经营概览、商品/分类/SKU 管理、订单管理（列表/详情/发货填物流单号），并把「发货」接入既有订单状态机 `PAID → SHIPPED`，买家端订单详情同步展示物流信息。

**Architecture:** 后端复用已存在的 `AdminGuard`（`req.user.role === 'ADMIN'`，JWT 校验时从 DB 取用户）与 catalog admin API；新增 `orders` 管理端控制器（列表/详情/发货）与 `Order.trackingNo/carrier` 迁移；发货在事务内调用 `OrderStateMachine.transition(PAID→SHIPPED, ADMIN)` 并写物流字段。前端新增独立 `AdminLayout`（与买家端 `Layout` 平级，路由 `/admin/*`）+ `AdminGuard`（游客→登录带 redirect，非 ADMIN→403 页）；admin API hooks 统一收口；商品编辑器支持动态图片/SKU 行。M6 分析看板在 M5 只做入口占位。

**Tech Stack:** NestJS 12 ESM / Prisma 7（新增一次迁移）/ React 19 + Router 8 + TanStack Query 5 + Tailwind 4 / react-hook-form（商品/分类表单）/ Vitest + RTL + supertest。

**Spec:** `docs/superpowers/specs/2026-11-12-goodthings-market-design.md`（§5 `/admin` 角色守卫、§6 订单状态机与发货、§11 管理后台页面、§13 工程质量、§14 里程碑 5）。前置：M1–M4 已合并 master（`1acee04`），管理端商品/分类/SKU API 与 `AdminGuard` 已存在。

## Global Constraints

- 版本基线不变；**不新增前端/后端依赖**（图表库 recharts 归 M6）。
- **数据库唯一变更**：`Order` 增加 `trackingNo String?` 与 `carrier String?`，一次 Prisma migration（`prisma migrate dev --name m5_order_logistics`）；不得改其他表。测试库由 `globalSetup` 的 `migrate deploy` 自动应用。
- **ADMIN 守卫**：管理端接口一律 `@UseGuards(AuthenticationGuard, AdminGuard)`（复用 `apps/api/src/common/admin.guard.ts`）；CUSTOMER → 403 `AUTH_FORBIDDEN`，未登录 → 401。前端 `/admin/*` 同样双重守卫（UI 路由守卫 + 后端 403 兜底）。
- **发货规则**：仅 `PAID` 可发货（→ `SHIPPED`，写 `shippedAt`，`OrderStatusHistory` operator=`ADMIN`，note 含物流信息）；`PENDING_PAYMENT/SHIPPED/COMPLETED/CANCELLED` → 409 `ORDER_ILLEGAL_TRANSITION`；`trackingNo` 必填（1..64），`carrier` 可选（≤50）。发货成功后买家端订单详情展示物流信息。
- **管理端不伪造数据**：概览页只展示真实计数（管理员商品/订单 total）与入口，不造趋势图（M6）；无「导出/批量」等未实现按钮。
- 管理端订单列表/详情返回买家信息（`id/name/email`），金额/条目沿用下单快照；列表支持 `status`、`orderNo`（包含匹配）、分页。
- 共享契约放 `@gm/shared`：`AdminOrderListQuery/adminOrderListQuerySchema`、`ShipOrderInput/shipOrderSchema`、`AdminOrderListItem`、`AdminOrderDetail`，`OrderDetail` 增加 `trackingNo/carrier`（`string | null`）；前端所有 OrderDetail 测试夹具同步补这两个字段。
- 前端 admin API 统一 `apps/web/src/api/admin.ts`；queryKey 收口到 `api/query-keys.ts`（`['admin', ...]`）；mutation 成功后按需 invalidate。
- 测试：API e2e（supertest + 测试库）；admin token = 注册普通用户后 `prisma.user.update({role:'ADMIN'})`（JWT validate 每次从 DB 取，无需重登录）；Web Vitest + RTL mock fetch。每任务先写失败测试。
- 分支 `feature/m5-admin`（基于 master）；SDD：controller 实现 + 每任务只读评审 + 四绿回归后合并。提交规范：`feat(api):`/`feat(web):`/`feat(shared):`/`fix(...)`/`docs:`。

### File Structure

```
packages/shared/src/schemas/order.ts        # + 物流字段 + admin 查询/发货 schema + AdminOrder* 类型     (T1)
packages/shared/src/schemas/order.spec.ts   # + admin schema 测试（新建/追加）                            (T1)

apps/api/prisma/schema.prisma               # Order + trackingNo/carrier                               (T2)
apps/api/prisma/migrations/<ts>_m5_order_logistics/migration.sql                                     (T2)
apps/api/src/orders/mappers.ts              # OrderDetail + trackingNo/carrier                        (T2)
apps/api/src/catalog/product.repository.ts  # + findAdminDetail(id)（任意状态）                        (T2)
apps/api/src/orders/admin/admin-orders.controller.ts  # GET/POST admin orders                       (T3)
apps/api/src/orders/orders.service.ts       # + listAll/detailForAdmin/ship                            (T3)
apps/api/src/orders/orders.module.ts        # + controller；catalog admin product detail 在 catalog 模块 (T2/T3)
apps/api/src/catalog/admin/admin-products.controller.ts # + GET :id（管理端详情）                     (T2)

apps/web/src/api/admin.ts                   # admin hooks（orders/products/categories）               (T4–T8)
apps/web/src/api/query-keys.ts              # + admin keys                                             (T4)
apps/web/src/features/admin/AdminGuard.tsx  # 角色守卫                                                  (T4)
apps/web/src/features/admin/AdminLayout.tsx # 侧栏 + 顶栏 + Outlet                                      (T4)
apps/web/src/features/admin/AdminOverviewPage.tsx                                        (T4)
apps/web/src/features/admin/AdminProductsPage.tsx / AdminProductEditorPage.tsx           (T5/T6)
apps/web/src/features/admin/AdminCategoriesPage.tsx                                      (T7)
apps/web/src/features/admin/AdminOrdersPage.tsx / AdminOrderDetailPage.tsx               (T8)
apps/web/src/features/orders/OrderDetailPage.tsx  # 买家端物流信息卡片                     (T8)
apps/web/src/components/layout/Header.tsx        # ADMIN 用户下拉显示「管理后台」           (T4)
apps/web/src/router.tsx                          # /admin/* 独立 Layout                     (T4–T8)
apps/web/src/i18n/{zh-CN,en-US}.ts               # admin 段 + orders 物流键                  (T4–T8)
apps/web/test/{admin-guard,admin-products,admin-categories,admin-orders}.spec.tsx        (T4–T8)
```

**Produces（M6 复用）：** `AdminLayout`/`AdminGuard`/`admin.ts` hooks；管理端订单/商品/分类页面；`GET/POST /api/admin/orders*`；`Order.trackingNo/carrier` 与买家端物流展示。

---

### Task 1: shared — 物流字段 + 管理端订单/发货契约

**Files:**
- Modify: `packages/shared/src/schemas/order.ts`, `packages/shared/src/schemas/order.spec.ts`（不存在则创建）
- Modify（同步类型夹具）: `apps/web/test/{checkout-page,order-detail,orders-page,pay-page}.spec.tsx`

**Interfaces:**
- Produces:
  - `OrderDetail` 新增 `trackingNo: string | null; carrier: string | null`
  - `adminOrderListQuerySchema`（`page`≥1 默认 1、`limit` 1..50 默认 20、`status?`、`orderNo?`≤50）→ `AdminOrderListQuery`
  - `shipOrderSchema`（`trackingNo` 1..64 必填、`carrier` ≤50 可选）→ `ShipOrderInput`
  - `AdminOrderUser { id; name; email }`；`AdminOrderListItem extends OrderListItem { user: AdminOrderUser }`；`AdminOrderDetail { order: OrderDetail; user: UserPublic }`

- [ ] **Step 1: 写失败测试**

`packages/shared/src/schemas/order.spec.ts`（新建）：

```ts
import { describe, expect, it } from 'vitest';
import { adminOrderListQuerySchema, shipOrderSchema } from './order.js';

describe('admin order schemas', () => {
  it('列表查询：默认 page=1/limit=20，status/orderNo 可选', () => {
    expect(adminOrderListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(adminOrderListQuerySchema.parse({ status: 'PAID', orderNo: 'GM1' })).toMatchObject({
      status: 'PAID',
      orderNo: 'GM1',
    });
    expect(() => adminOrderListQuerySchema.parse({ limit: 100 })).toThrow();
  });

  it('发货：trackingNo 必填、carrier 可选', () => {
    expect(shipOrderSchema.parse({ trackingNo: 'SF123' })).toEqual({ trackingNo: 'SF123' });
    expect(() => shipOrderSchema.parse({ trackingNo: '' })).toThrow();
    expect(() => shipOrderSchema.parse({ trackingNo: 'SF123', carrier: '顺丰' })).not.toThrow();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/shared test`
Expected: FAIL（schema 未导出）。

- [ ] **Step 3: 实现**

`order.ts`：`OrderDetail` 追加两字段；追加：

```ts
export const adminOrderListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(ORDER_STATUSES).optional(),
  orderNo: z.string().max(50).optional(),
});
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;

export const shipOrderSchema = z.object({
  trackingNo: z.string().min(1).max(64),
  carrier: z.string().max(50).optional(),
});
export type ShipOrderInput = z.infer<typeof shipOrderSchema>;

export interface AdminOrderUser { id: string; name: string; email: string; }
export interface AdminOrderListItem extends OrderListItem { user: AdminOrderUser; }
export interface AdminOrderDetail { order: OrderDetail; user: UserPublic; }
```

（`UserPublic` 同文件已从 `./auth.js` 可用？若 order.ts 未 import，则从 `./auth.js` import type。）

同步 4 个 web 测试夹具：在 ORDER/order 对象中补 `trackingNo: null, carrier: null`（订单详情/列表/结算/收银台用的 OrderDetail 类型）。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared test && pnpm --filter @gm/shared build && pnpm --filter @gm/web exec tsc --noEmit`
Expected: PASS / exit 0。

- [ ] **Step 5: Commit**

```bash
git add packages/shared apps/web/test
git commit -m "feat(shared): order logistics fields and admin order contracts"
```

---

### Task 2: Order 物流字段迁移 + mapper + 管理端商品详情

**Files:**
- Modify: `apps/api/prisma/schema.prisma`（Order +2 字段）, 新增 migration 目录
- Modify: `apps/api/src/orders/mappers.ts`, `apps/api/src/catalog/product.repository.ts`, `apps/api/src/catalog/admin/admin-products.controller.ts`
- Create/Modify: `apps/api/test/admin-products.e2e-spec.ts`（管理端商品详情）

**Interfaces:**
- Produces: 迁移后 `Order.trackingNo/carrier`；`toOrderDetail` 返回物流字段；`ProductRepository.findAdminDetail(id): Promise<ProductPublic | null>`；`GET /api/admin/products/:id`（ADMIN，任意状态，404 `PRODUCT_NOT_FOUND`）

- [ ] **Step 1: 写失败测试**

创建 `apps/api/test/admin-products.e2e-spec.ts`（沿用 e2e 模板）：

```ts
it('管理端商品详情：ADMIN 可读任意状态；CUSTOMER 403', async () => {
  // 前置 seed：category c1；product p1 status ON_SALE（sku-1）；product p2 status OFF_SALE
  const admin = await adminToken(); // 注册后 prisma.user.update role=ADMIN（JWT validate 每次读 DB）
  const offSale = await auth(request(server).get('/api/admin/products/p2'), admin);
  expect(offSale.status).toBe(200);
  expect(offSale.body.status).toBe('OFF_SALE');
  expect(offSale.body.skus).toHaveLength(1);

  const customer = await userToken('c@b.com');
  const forbidden = await auth(request(server).get('/api/admin/products/p1'), customer);
  expect(forbidden.status).toBe(403);
  expect(forbidden.body.code).toBe('AUTH_FORBIDDEN');

  const missing = await auth(request(server).get('/api/admin/products/nope'), admin);
  expect(missing.status).toBe(404);
  expect(missing.body.code).toBe('PRODUCT_NOT_FOUND');
});
```

并在 `apps/api/test/orders.e2e-spec.ts` 追加：订单详情响应包含 `trackingNo: null, carrier: null`（创建订单后 GET 详情断言）。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/admin-products.e2e-spec.ts test/orders.e2e-spec.ts`
Expected: FAIL（路由 404 / 字段缺失 / 迁移未应用）。

- [ ] **Step 3: 实现**

1. schema：

```prisma
model Order {
  ...
  shippedAt       DateTime?
  trackingNo      String?
  carrier         String?
  completedAt     DateTime?
  ...
}
```

2. 迁移：`pnpm --filter @gm/api exec prisma migrate dev --name m5_order_logistics`（使用 .env 的 dev DB；测试库由 globalSetup `migrate deploy` 自动同步）。
3. `mappers.ts#toOrderDetail` 追加 `trackingNo: o.trackingNo, carrier: o.carrier`。
4. `ProductRepository.findAdminDetail(id)`：复制 `listAdmin` 的 select/mapper，按 id 查且不过滤 status（返回 `ProductPublic | null`；含 status/images/skus）。
5. `AdminProductsController` 追加：

```ts
@Get(':id')
async detail(@Param('id') id: string) {
  const product = await this.repo.findAdminDetail(id);
  if (!product) throw new NotFoundException({ code: ErrorCodes.PRODUCT_NOT_FOUND, message: 'Product not found' });
  return product;
}
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run test/admin-products.e2e-spec.ts test/orders.e2e-spec.ts`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "feat(api): order logistics migration and admin product detail"
```

---

### Task 3: 管理端订单 API（列表 / 详情 / 发货）

**Files:**
- Create: `apps/api/src/orders/admin/admin-orders.controller.ts`, `apps/api/test/admin-orders.e2e-spec.ts`
- Modify: `apps/api/src/orders/orders.service.ts`, `apps/api/src/orders/orders.module.ts`

**Interfaces:**
- Produces:
  - `GET /api/admin/orders?page&limit&status&orderNo` → `{ items: AdminOrderListItem[]; total; page; limit }`
  - `GET /api/admin/orders/:id` → `AdminOrderDetail`
  - `POST /api/admin/orders/:id/ship` body `{ trackingNo, carrier? }` → `AdminOrderDetail`（PAID→SHIPPED + shippedAt + tracking + history ADMIN）
  - `OrdersService.listAll(q)` / `detailForAdmin(orderId)` / `ship(orderId, input)`
  - 404 `ORDER_NOT_FOUND`；非法状态 409 `ORDER_ILLEGAL_TRANSITION`

- [ ] **Step 1: 写失败测试**

`apps/api/test/admin-orders.e2e-spec.ts`（模板同 payments/orders；seed 产品/地址；helpers `userToken/adminToken/createOrder/markPaid`）：

```ts
it('CUSTOMER 访问管理端订单 → 403', async () => { ... });

it('管理端列表：status/orderNo 过滤 + 买家信息', async () => {
  const token = await userToken();
  const orderId = await createOrder(token); // PENDING_PAYMENT
  const admin = await adminToken();
  const list = await auth(request(server).get('/api/admin/orders?status=PENDING_PAYMENT'), admin);
  expect(list.status).toBe(200);
  expect(list.body.total).toBe(1);
  expect(list.body.items[0]).toMatchObject({ id: orderId, user: { email: 'a@b.com' } });

  const byNo = await auth(request(server).get(`/api/admin/orders?orderNo=${list.body.items[0].orderNo}`), admin);
  expect(byNo.body.total).toBe(1);
});

it('管理端详情：含买家/地址/条目/时间线/物流字段', async () => {
  const token = await userToken();
  const orderId = await createOrder(token);
  const admin = await adminToken();
  const detail = await auth(request(server).get(`/api/admin/orders/${orderId}`), admin);
  expect(detail.status).toBe(200);
  expect(detail.body.order.id).toBe(orderId);
  expect(detail.body.order.trackingNo).toBeNull();
  expect(detail.body.user.email).toBe('a@b.com');
  expect(detail.body.order.items).toHaveLength(1);
});

it('发货：PAID→SHIPPED + 物流字段 + history(ADMIN)；重复发货/非法状态 409', async () => {
  const token = await userToken();
  const orderId = await createOrder(token);
  const admin = await adminToken();
  await markPaid(orderId); // prisma.order.update status='PAID', paidAt=now
  const shipped = await auth(request(server).post(`/api/admin/orders/${orderId}/ship`), admin).send({ trackingNo: 'SF123456', carrier: '顺丰' });
  expect(shipped.status).toBe(200);
  expect(shipped.body.order.status).toBe('SHIPPED');
  expect(shipped.body.order.trackingNo).toBe('SF123456');
  expect(shipped.body.order.carrier).toBe('顺丰');
  expect(shipped.body.order.shippedAt).toBeTruthy();
  expect(shipped.body.order.history.some((h: any) => h.toStatus === 'SHIPPED' && h.operator === 'ADMIN')).toBe(true);

  const again = await auth(request(server).post(`/api/admin/orders/${orderId}/ship`), admin).send({ trackingNo: 'X' });
  expect(again.status).toBe(409);
  expect(again.body.code).toBe('ORDER_ILLEGAL_TRANSITION');

  const pendingId = await createOrder(token);
  const bad = await auth(request(server).post(`/api/admin/orders/${pendingId}/ship`), admin).send({ trackingNo: 'X' });
  expect(bad.status).toBe(409);

  const invalid = await auth(request(server).post(`/api/admin/orders/${pendingId}/ship`), admin).send({ trackingNo: '' });
  expect(invalid.status).toBe(400);
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/admin-orders.e2e-spec.ts`
Expected: FAIL（404）。

- [ ] **Step 3: 实现**

`OrdersService` 追加：

```ts
async listAll(q: AdminOrderListQuery) {
  const where = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.orderNo ? { orderNo: { contains: q.orderNo } } : {}),
  };
  const [total, rows] = await this.prisma.$transaction([
    this.prisma.order.count({ where }),
    this.prisma.order.findMany({
      where,
      include: { items: true, history: true, user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    }),
  ]);
  return { items: rows.map(toAdminOrderListItem), total, page: q.page, limit: q.limit };
}

async detailForAdmin(orderId: string): Promise<AdminOrderDetail> {
  const order = await this.prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true, history: true, user: true },
  });
  if (!order) throw new NotFoundException({ code: ErrorCodes.ORDER_NOT_FOUND, message: 'Order not found' });
  return toAdminOrderDetail(order);
}

async ship(orderId: string, input: ShipOrderInput): Promise<AdminOrderDetail> {
  const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { items: true, history: true } });
  if (!order) throw new NotFoundException({ code: ErrorCodes.ORDER_NOT_FOUND, message: 'Order not found' });
  const updated = await this.prisma.$transaction(async (tx) => {
    await this.stateMachine.transition(tx, order, 'SHIPPED', 'ADMIN', `shipped${input.carrier ? ` via ${input.carrier}` : ''} ${input.trackingNo}`);
    await tx.order.update({ where: { id: orderId }, data: { trackingNo: input.trackingNo, carrier: input.carrier ?? null } });
    const full = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, history: true, user: true } });
    return full;
  });
  return toAdminOrderDetail(updated);
}
```

`mappers.ts` 追加 `toAdminOrderListItem/toAdminOrderDetail`（`user` 字段裁剪为 `{id,name,email}`）。

`admin-orders.controller.ts`：`@UseGuards(AuthenticationGuard, AdminGuard)` + `@Controller('admin/orders')`，三个端点（`@Query({schema: adminOrderListQuerySchema})`、`@Body({schema: shipOrderSchema})`）。`OrdersModule` 注册 controller。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run test/admin-orders.e2e-spec.ts`
Expected: PASS（5 例）。

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "feat(api): admin order list detail and ship endpoints"
```

---

### Task 4: 前端 admin 外壳 + 角色守卫 + 路由 + 概览 + Header 入口

**Files:**
- Create: `apps/web/src/features/admin/{AdminGuard,AdminLayout,AdminOverviewPage}.tsx`, `apps/web/src/api/admin.ts`（T4 仅 orders 基础，后续追加）, `apps/web/test/admin-guard.spec.tsx`
- Modify: `apps/web/src/api/query-keys.ts`, `apps/web/src/router.tsx`, `apps/web/src/components/layout/Header.tsx`, i18n `admin` 段 + `nav.admin`

**Interfaces:**
- Produces:
  - `<AdminGuard>`：`loading`→Spinner；`guest`→`/login?redirect=`；`authed && role!=='ADMIN'`→403 页（`admin.forbidden` + 返回首页）；ADMIN→children
  - `<AdminLayout>`：侧栏导航（概览 `/admin`、商品 `/admin/products`、分类 `/admin/categories`、订单 `/admin/orders`、数据看板 disabled「里程碑 6」）+ 顶栏（返回商城 `/`、用户名/退出），`<Outlet/>`
  - `/admin` 路由树（在买家端 `<Layout>` 之外）
  - `AdminOverviewPage`：真实计数卡片（商品 total、订单 total，来自 admin API）+ 待发货订单快捷入口；无假图表
  - Header：`user.role === 'ADMIN'` 时下拉显示「管理后台」链接
  - `queryKeys.adminOrders(params)` / `adminOrder(id)` / `adminProducts(params)` / `adminProduct(id)`

- [ ] **Step 1: 写失败测试**

`apps/web/test/admin-guard.spec.tsx`：

```tsx
// 3 例：游客访问 /admin → 跳登录并带 redirect=/admin；
// CUSTOMER → 渲染 403 文案（admin.forbidden）；ADMIN → 渲染 ADMIN CONTENT。
// mock：/auth/refresh + /auth/me（ADMIN/CUSTOMER 双角色），render MemoryRouter + AuthProvider + Routes(['/admin' guard, '/login' probe])
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/admin-guard.spec.tsx`
Expected: FAIL（模块缺失）。

- [ ] **Step 3: 实现**

`AdminGuard`（复用 `useAuth`）：

```tsx
export function AdminGuard({ children }: { children: ReactNode }) {
  const { user, status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <div className="flex justify-center py-24"><Spinner /></div>;
  if (status === 'guest') return <Navigate to={`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (user?.role !== 'ADMIN') return <EmptyState title={t('admin.forbidden')} description={t('admin.forbiddenDesc')} action={<Link to="/">{t('admin.backToStore')}</Link>} />;
  return <>{children}</>;
}
```

`AdminLayout`：深色侧栏（`bg-brand-deep text-white`）+ 主区 `bg-bg min-h-screen`，NavLink active 样式；顶栏右侧 `Link to="/"` 返回商城 + 用户名/退出。

`router.tsx`：

```tsx
<Routes>
  <Route element={<Layout />}> ...现有买家端路由... </Route>
  <Route path="/admin" element={<AdminGuard><AdminLayout /></AdminGuard>}>
    <Route index element={<AdminOverviewPage />} />
    <Route path="products" element={<AdminProductsPage />} />
    <Route path="products/new" element={<AdminProductEditorPage />} />
    <Route path="products/:id" element={<AdminProductEditorPage />} />
    <Route path="categories" element={<AdminCategoriesPage />} />
    <Route path="orders" element={<AdminOrdersPage />} />
    <Route path="orders/:id" element={<AdminOrderDetailPage />} />
  </Route>
  <Route path="*" element={<NotFoundPage />} />
</Routes>
```

（T4 先创建空占位页面文件供路由引用，T5–T8 替换；`NotFoundPage` 从 Layout 子路由移到顶层，仍复用 Layout？顶层 404 页面无 Header——保持现状：`*` 仍放 Layout 内，admin 内部未匹配用 `<Navigate to="/admin" replace/>` 兜底。）

`api/admin.ts`（T4 起逐步添加）：

```ts
export function useAdminOrders(params: AdminOrderListQuery) { ... GET /admin/orders?..., queryKeys.adminOrders(params), staleTime 30s }
export function useAdminOrder(id: string) { ... GET /admin/orders/:id, enabled id }
export function useShipOrder(id: string) { ... POST /admin/orders/:id/ship, invalidate adminOrder + adminOrdersRoot }
export function useAdminProducts(params: AdminListQuery) { ... GET /admin/products }
export function useSetProductStatus(id: string, status: 'ON_SALE'|'OFF_SALE') { ... POST .../on-sale|off-sale, invalidate products }
export function useAdminProduct(id: string) { ... GET /admin/products/:id }
export function useSaveProduct(mode:'create'|'edit', id?: string) { ... POST /admin/products 或 PATCH /admin/products/:id }
export function useAdminCategories() { return useCategories(); }  // 公开树已够
export function useCreateCategory/useUpdateCategory/useDeleteCategory() { ... invalidate ['categories'] }
```

`AdminOverviewPage`：`useAdminProducts({ page:1, limit:1 })` + `useAdminOrders({ page:1, limit:1 })` → 两个计数卡 + `status=PAID` 待发货数（再取一次 list）→ 链接跳转；loading/error 复用 Spinner/EmptyState。

`Header`：admin 下拉加 `{user.role === 'ADMIN' && <Link to="/admin">{t('nav.admin')}</Link>}`。

i18n `admin` 段（zh/en 键一致）：`title/overview/products/categories/orders/analyticsSoon/forbidden/forbiddenDesc/backToStore/backToStorefront/logout/productCount/orderCount/pendingShipCount/...`（后续任务追加）。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run test/admin-guard.spec.tsx && pnpm --filter @gm/web exec tsc --noEmit`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): admin shell role guard routes and overview"
```

---

### Task 5: 管理端商品列表（状态筛选 + 上下架）

**Files:**
- Create: `apps/web/src/features/admin/AdminProductsPage.tsx`, `apps/web/test/admin-products.spec.tsx`
- Modify: `apps/web/src/api/admin.ts`（如 T4 未含 products hooks）, i18n admin 段

**Interfaces:**
- Consumes: `GET /api/admin/products`（`adminListQuerySchema`：page/limit/status/search）、`POST /api/admin/products/:id/on-sale|off-sale`
- Produces：商品列表（状态 tabs：全部 / DRAFT / ON_SALE / OFF_SALE；搜索框；分页；行：缩略图/中英名/状态 Badge/最低价/库存合计/上下架按钮/编辑链接）；「新建商品」→ `/admin/products/new`

- [ ] **Step 1: 写失败测试**

`apps/web/test/admin-products.spec.tsx`：
```tsx
// mock admin 用户 + GET /api/admin/products 返回 2 条（ON_SALE/OFF_SALE）
// 1) 渲染列表 + 状态徽标；点击「下架」调用 POST /api/admin/products/p1/off-sale
// 2) 状态 tab「在售」写 URL ?status=ON_SALE 且请求带 status
```

- [ ] **Step 2: 运行确认失败** → Run: `pnpm --filter @gm/web exec vitest run test/admin-products.spec.tsx`，Expected FAIL。

- [ ] **Step 3: 实现**

页面要点：`useSearchParams` 解析 `status/page/search`；状态 tabs `全部 + DRAFT/ON_SALE/OFF_SALE`（写 URL、重置 page）；搜索框回车写 `search`；表格/卡片行；`useSetProductStatus` mutation + toast（成功/错误共享词典）；分页复用 `components/ui/Pagination`；loading/error/empty；`新建商品` Link。i18n 追加 `admin.productsTitle/productStatus* /newProduct/onSale/offSale/searchPlaceholder/minPrice/stockTotal` 等。

- [ ] **Step 4: 运行确认通过** → Run: `pnpm --filter @gm/web exec vitest run`。

- [ ] **Step 5: Commit** → `git commit -m "feat(web): admin product list with status filter and on/off sale"`

---

### Task 6: 管理端商品编辑器（新建/编辑 + 图片 + SKU）

**Files:**
- Create: `apps/web/src/features/admin/AdminProductEditorPage.tsx`
- Modify: `apps/web/src/api/admin.ts`, `apps/web/test/admin-products.spec.tsx`（追加编辑器用例）, i18n admin 段

**Interfaces:**
- Consumes: `GET /api/admin/products/:id`（编辑回填）、`POST /api/admin/products`、`PATCH /api/admin/products/:id`、`useCategories()`（分类下拉）
- Produces：表单（分类 select、状态 select、中英名称/描述、图片 URL 列表增删、SKU 行增删：specName/price/stock/skuCode）；提交前用 `createProductSchema.safeParse` 校验（失败 toast `admin.formInvalid`），成功 → toast + 返回列表；编辑时用 `PATCH` 提交完整字段；页面标题区分新建/编辑。

- [ ] **Step 1: 写失败测试（追加）**：
```tsx
it('新建商品：填表 + 添加 SKU → POST /api/admin/products 请求体含嵌套 images/skus', async () => { ... });
it('编辑商品：回填商品并 PATCH（完整字段）', async () => { ... });
```

- [ ] **Step 2: 运行确认失败** → `vitest run test/admin-products.spec.tsx` FAIL。

- [ ] **Step 3: 实现**：用 `useState` 管理动态数组（RHF 对嵌套数组支持可用但表单简单，改用受控 state + 提交时 zod safeParse 更直接）；图片行（url + sort 自动 index）；SKU 行（4 字段）；`useAdminProduct(id)` 回填（编辑模式）；提交 `useSaveProduct`；错误 toast；`required` 必填提示；分类平铺下拉（含子分类缩进）。

- [ ] **Step 4: 运行确认通过** → `vitest run`。

- [ ] **Step 5: Commit** → `git commit -m "feat(web): admin product editor with images and skus"`

---

### Task 7: 管理端分类管理

**Files:**
- Create: `apps/web/src/features/admin/AdminCategoriesPage.tsx`, `apps/web/test/admin-categories.spec.tsx`
- Modify: `apps/web/src/api/admin.ts`, i18n admin 段

**Interfaces:**
- Consumes: `GET /api/categories`（树）、`POST/PATCH/DELETE /api/admin/categories[/:id]`
- Produces：分类树列表（缩进、slug、中英名、排序）、新增/编辑弹层表单（slug/zh/en/parent/sort）、删除（`window.confirm`，`CATEGORY_IN_USE` 时共享词典 toast）；成功后 invalidate `['categories']`。

- [ ] **Step 1: 写失败测试**：3 例（渲染树；新增 POST body；编辑 PATCH + 删除 DELETE）。
- [ ] **Step 2: 运行确认失败**。
- [ ] **Step 3: 实现**（表单用 RHF + `createCategorySchema`；编辑用 `updateCategorySchema` 或直接 create schema 全字段 PATCH）。
- [ ] **Step 4: 运行确认通过**。
- [ ] **Step 5: Commit** → `git commit -m "feat(web): admin category management"`

---

### Task 8: 管理端订单管理（列表/详情/发货）+ 买家端物流展示

**Files:**
- Create: `apps/web/src/features/admin/AdminOrdersPage.tsx`, `.../AdminOrderDetailPage.tsx`, `apps/web/test/admin-orders.spec.tsx`
- Modify: `apps/web/src/features/orders/OrderDetailPage.tsx`（买家端物流卡片）, `apps/web/test/order-detail.spec.tsx`（物流用例）, i18n admin 段 + orders 物流键

**Interfaces:**
- Consumes: `useAdminOrders`、`useAdminOrder`、`useShipOrder`；共享 `OrderStatusBadge`/`OrderTimeline`/`parseAddressSnapshot`
- Produces：
  - 订单列表：状态 tabs（全部 + 5 状态）、orderNo 搜索、分页；行：orderNo/买家 name+email/状态徽标/合计/时间/「查看」链接
  - 订单详情：买家信息、地址快照、条目快照、金额、时间线；`PAID` 时展示发货表单（trackingNo 必填 + carrier 可选）→ POST ship → toast + 刷新；已发货显示物流信息
  - 买家端订单详情：当 `trackingNo` 存在时展示「物流信息」卡片（carrier + trackingNo）

- [ ] **Step 1: 写失败测试**：`admin-orders.spec.tsx` 2 例（列表渲染 + PAID 详情发货 POST body/刷新）；`order-detail.spec.tsx` 追加 1 例（trackingNo 渲染物流）。
- [ ] **Step 2: 运行确认失败**。
- [ ] **Step 3: 实现**（页面 + hooks + i18n：`admin.ordersTitle/buyer/ship/shipTitle/trackingNo/carrier/shipSubmit/shipped/logistics` 等）。
- [ ] **Step 4: 运行确认通过**。
- [ ] **Step 5: Commit** → `git commit -m "feat(web): admin order management and buyer logistics display"`

---

### Task 9: README + 全量回归

**Files:**
- Modify: `README.md`（管理后台章节：`/admin` 入口、seed 管理员账号、发货演示、API 表补充 admin orders；更新里程碑进度）

- [ ] **Step 1: README 增补**

```markdown
## 管理后台（里程碑 5）

- 入口：http://localhost:5173/admin（需 ADMIN 登录：seed 账号 `admin@goodthings.market` / `<见 .env 的 SEED_ADMIN_PASSWORD>`）。
- 页面：经营概览（真实计数）、商品/分类/SKU 管理（含上下架、图片与 SKU 编辑）、订单管理（状态筛选、详情、发货填物流单号）。
- 发货：PAID 订单 → 填跟踪号/承运商 → 订单变 SHIPPED，买家端订单详情展示物流；发货 7 天后自动 COMPLETED（既有扫描器）。
- 数据看板（recharts）归里程碑 6，当前为入口占位。
```

并在「购物车 / 订单 / 地址 API」后追加管理端订单 API 表：
```
| GET | /api/admin/orders | 全量订单（status/orderNo/page/limit，ADMIN） |
| GET | /api/admin/orders/:id | 订单详情（含买家信息，ADMIN） |
| POST | /api/admin/orders/:id/ship | 发货（trackingNo/carrier，PAID→SHIPPED，ADMIN） |
```

- [ ] **Step 2: 全量回归**

```powershell
pnpm --filter @gm/shared build
pnpm --filter @gm/web exec tsc --noEmit
pnpm test
pnpm lint
pnpm build
```
Expected: shared 全过；api 全过（含新增 admin-products/admin-orders）；web 全过（含新增 admin 用例）；lint/build/tsc 无错。

- [ ] **Step 3: Commit** → `git commit -m "docs: admin console guide and m5 regression"`

---

## Self-Review 记录

- **Spec 覆盖**：§5 `/admin` 角色守卫（后端 AdminGuard + 前端 AdminGuard 双层）✓；§6 发货驱动 `PAID→SHIPPED` + 物流单号 + history(ADMIN)、7 天自动完成沿用既有 scheduler ✓；§11 管理后台商品/分类/SKU、订单发货、看板壳 ✓（真实图表归 M6）；§13 测试/类型/迁移 ✓；§14 里程碑 5 ✓。
- **占位符扫描**：无 TBD/TODO；概览不造假图表、无未实现按钮（数据看板仅入口占位并标注 M6）。
- **类型一致性**：`trackingNo/carrier` 在 Prisma → shared `OrderDetail` → API mapper → 前端 OrderDetail 全链路同名；`AdminOrderListQuery/ShipOrderInput` 由 T1 定义、T3 消费；admin hooks 名称在 T4 定义、T5–T8 消费；`AdminProductsPage/AdminProductEditorPage` 路由由 T4 占位文件、T5/T6 替换（scaffold-then-replace，reviewer 不应把占位当缺陷）。
- **后端既有资产复用**：`AdminGuard`、catalog admin API、`OrderStateMachine`、`OrdersScheduler.autoComplete`、`OrderStatusBadge`/`OrderTimeline`/`parseAddressSnapshot`（前端）均已存在，不重复实现。
- **已知取舍**：概览不做真实趋势图（M6）；商品图片为 URL 输入（无上传服务，spec 未含对象存储）；管理端不做批量操作/导出（原型超前，YAGNI）；发货只允许一次（重复发货 409），暂无「修改物流单号」端点（需要时 M6 再补）。
