# Milestone 3 (Frontend): 购物车 / 结算 / 订单 / 个人中心 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在已完成的买家端 storefront（首页/PLP/PDP/认证）之上补齐 **M3 前端闭环**：购物车 → 确认订单（选地址，下单）→ 订单列表/详情（取消、确认收货）→ 个人中心（地址管理），并接入受保护路由与真实购物车角标。

**Architecture:** 复用 M2 的 `apiFetchAuthed`/TanStack Query/i18n/UI 组件；新增 `api/{cart,orders,addresses}.ts` hooks（queryKey 统一收口、mutation 后按需 `setQueryData`/`invalidateQueries`）；页面按 feature 目录拆分；`/cart`、`/checkout`、`/orders`、`/orders/:id`、`/account` 经 `ProtectedRoute` 守卫（游客 → `/login?redirect=`）；URL searchParams 作为订单列表状态源（与 PLP 同模式）。支付页/支付动作归 M4，本里程碑在订单详情用占位 toast。

**Tech Stack:** React 19.3 / Vite 8 / React Router 8 / TanStack Query 5 / Tailwind 4 / react-i18next / react-hook-form + zod（复用 `@gm/shared` schema）/ Vitest + RTL（jsdom，mock `globalThis.fetch`）。

**Spec:** `docs/superpowers/specs/2026-11-12-goodthings-market-design.md`（§10 i18n、§11 买家端页面结构、§12 错误处理、§13 工程质量）。视觉与交互蓝本：`prototype/index.html`（`view-cart` / `view-checkout` / `view-orders` / `view-order-detail` / `view-account`）。后端契约来源：`docs/superpowers/plans/2026-11-15-milestone-3-backend-cart-orders-stock.md` 与 `packages/shared/src/schemas/{cart,order,address}.ts`。

## Global Constraints

- 版本基线沿用 M2：Node 22 LTS、TS 5.9 strict、React 19、Vite 8、Router 8、TQ 5、Tailwind 4；**不新增依赖**。
- 认证：所有 cart/orders/addresses 请求走 `apiFetchAuthed`（401 自动 refresh 重试）；access token 只存内存；游客访问受保护页面 → `/login?redirect=<pathname+search>`（`lib/navigation.ts#safeRedirect` 已在登录页做回跳净化）。
- **本里程碑范围**：购物车页、确认订单页（地址选择 + 下单）、订单列表/详情（取消/确认收货）、个人中心（地址 CRUD + 账号信息 + 退出）。**不在范围**：支付页与支付动作（M4，订单详情用 toast「支付功能将在里程碑 4 开放」）、优惠/收藏/评价（M7，不渲染或占位 toast）、管理后台（M5）。
- **后端事实约束**（不得假造）：`POST /api/orders` 请求体为 `{ addressId, items:[{skuId,quantity}] }`（服务端从显式 items 下单，下单后清理购物车同 sku 条目）；订单无「买家备注」字段 → 结算页**不渲染**备注输入；购物车无勾选/全选语义 → 首版**整单结算**（不做条目勾选）；运费规则后端未建模 → 展示「免运费」0 元；订单详情 `addressSnapshot` 为后端 Address 实体序列化（含 `receiverName/phone/province/city/district/detail`），前端按可选字段安全解析。
- **i18n 段键所有权**：本计划新增 `cart`（T2）、`account`（T3）、`checkout`（T4）、`orders`（T5 起，T6/T7 追加）；`nav` 追加 `orders/account/favSoon`（T1）。zh-CN / en-US 键集必须 parity（已有测试守卫）。
- 价格：一律 `<Price>`（`¥` + `toFixed(2)` + tabular-nums）。日期：`lib/format.ts#formatDateTime(iso, lang)`（`Intl.DateTimeFormat`，zh/en locale）。
- 状态文案/枚举：`ORDER_STATUSES` 来自 `@gm/shared`；二期状态 `REFUNDING/REFUNDED` 在筛选 tab 与徽标映射中保留翻译键但不展示 tab。
- 错误展示：信封 `ApiError.code` → `@gm/shared` 的 `zhCN.errors`/`enUS.errors`（`i18n/errors.ts#errorMessage`）；mutation 失败一律 toast（`tone='danger'`）。
- 测试：Vitest + RTL（jsdom），mock `globalThis.fetch`（按 URL 片段路由），不起 MSW、不连真库；每任务先写失败测试再实现。命令：`pnpm --filter @gm/shared build`（首次/共享包变更后）、`pnpm --filter @gm/web exec vitest run`、`pnpm --filter @gm/web exec tsc --noEmit`。
- ESM、conventional commits：`feat(web): ...` / `fix(web): ...` / `test(web): ...` / `docs: ...`。
- 分支：`feature/m3-frontend-cart-checkout-orders`（基于 `master`）。SDD：controller 按 brief 自做（TDD），每任务派只读独立评审；评审问题 Important 全修、Minor 记台账。

### Query 约定（所有任务共用）

`apps/web/src/api/query-keys.ts`（T1 建）：

```ts
import type { OrderListQuery } from '@gm/shared';

export const queryKeys = {
  cart: ['cart'] as const,
  addresses: ['addresses'] as const,
  ordersRoot: ['orders'] as const,
  orders: (params: OrderListQuery) => ['orders', params] as const,
  order: (id: string) => ['order', id] as const,
  user: ['user'] as const,
};
```

- 列表 queryKey 用 `[...root, params]`；失效用 `invalidateQueries({ queryKey: queryKeys.ordersRoot })`（前缀匹配）。
- cart 的 `PATCH`/`POST` 直接返回 `CartPublic` → `setQueryData(queryKeys.cart, cart)`（角标与合计即时更新）；`DELETE` 返回 204 → `invalidateQueries`。
- 下单成功：`setQueryData(order(id), detail)` + invalidate `cart`、`ordersRoot`，然后 `navigate('/orders/:id', { replace: true })`。

## File Structure

```
apps/web/src/
├── api/
│   ├── cart.ts            # useCart / useCartItemCount / useUpdateCartItem / useRemoveCartItem       (T1/T2)
│   ├── addresses.ts       # useAddresses / useCreateAddress / useUpdateAddress / useDeleteAddress    (T3)
│   ├── orders.ts          # useOrders / useOrder / useCreateOrder / useCancelOrder / useConfirmReceipt(T4–T7)
│   └── query-keys.ts      # queryKey 收口                                                           (T1)
├── lib/
│   └── format.ts          # formatDateTime（zh/en）                                                  (T5)
├── components/
│   ├── ui/Pagination.tsx  # 从 features/plp/Pagination.tsx 移入（通用组件，PLP/订单列表共用）        (T5)
│   └── address/AddressForm.tsx  # 地址表单弹层（账号页 + 结算页共用）                                 (T3)
├── features/
│   ├── auth/ProtectedRoute.tsx                                                                    (T1)
│   ├── cart/{CartPage,CartItemRow,CartSummary}.tsx                                                (T2)
│   ├── account/{AccountPage,AddressList}.tsx                                                      (T3)
│   ├── checkout/{CheckoutPage,CheckoutAddress,CheckoutGoods,CheckoutSummary}.tsx                   (T4)
│   └── orders/{OrdersPage,OrderStatusBadge,OrderDetailPage,OrderTimeline,address-snapshot.ts}.tsx  (T5–T7)
└── features/stubs/CartStubPage.tsx  # 删除（T2）
apps/web/test/
├── protected-route.spec.tsx / cart-page.spec.tsx / account-page.spec.tsx / checkout-page.spec.tsx
├── orders-page.spec.tsx / order-detail.spec.tsx
└── header.spec.tsx / pdp-page.spec.tsx（按新契约更新）
```

**Produces（M4 支付计划按此对接）：** `useCart`/`useOrders`/`useOrder`/`useCreateOrder`/`useCancelOrder`/`useConfirmReceipt`/`useAddresses`；`ProtectedRoute`；`formatDateTime`；订单状态/时间线组件；地址表单组件；`cart`/`checkout`/`orders`/`account` i18n 段。

---

### Task 1: 路由守卫 + 购物车查询 hook + Header 真实角标 + PDP 加购失效

**Files:**
- Create: `apps/web/src/api/query-keys.ts`, `apps/web/src/api/cart.ts`, `apps/web/src/features/auth/ProtectedRoute.tsx`, `apps/web/test/protected-route.spec.tsx`
- Modify: `apps/web/src/components/layout/Header.tsx`, `apps/web/src/features/pdp/PdpPage.tsx`, `apps/web/src/i18n/zh-CN.ts`, `apps/web/src/i18n/en-US.ts`（`nav.orders/account/favSoon`）, `apps/web/test/header.spec.tsx`

**Interfaces:**
- Consumes: `useAuth()` 的 `status`；`apiFetchAuthed`；TanStack Query。
- Produces（T2–T7 依赖）:
  - `queryKeys`（见上）
  - `useCart(): UseQueryResult<CartPublic>`（`enabled: status === 'authed'`，`staleTime: 30_000`）
  - `useCartItemCount(): number`（sum of `quantity`，无数据为 0）
  - `<ProtectedRoute>{children}</ProtectedRoute>`：`loading` → 居中 `<Spinner/>`；`guest` → `<Navigate to={`/login?redirect=${encodeURIComponent(pathname+search)}`} replace />`；`authed` → children
  - `useUpdateCartItem()`：`mutationFn({ itemId, quantity })` → `PATCH /cart/items/:id` → `setQueryData(cart)`（T2 用）
  - `useRemoveCartItem()`：`mutationFn(itemId)` → `DELETE /cart/items/:id`（204）→ `invalidateQueries(cart)`（T2 用）
  - Header：登录用户下拉增加「我的订单 `/orders`」「个人中心 `/account`」；角标显示真实件数（0 时隐藏）

- [ ] **Step 1: 写失败测试**

`apps/web/test/protected-route.spec.tsx`：

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '../src/features/auth/ProtectedRoute.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}{location.search}</span>;
}

function mockFetch(authed: boolean) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (!authed && url.includes('/auth/refresh')) return json({ code: 'AUTH_UNAUTHENTICATED' }, 401);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    return json({});
  });
}

function renderGuarded(initial: string) {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<div>LOGIN PAGE</div>} />
          <Route
            path="/secret"
            element={
              <ProtectedRoute>
                <div>SECRET</div>
              </ProtectedRoute>
            }
          />
        </Routes>
        <LocationProbe />
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('ProtectedRoute', () => {
  it('游客访问受保护页 → 登录页并带 redirect（含 search）', async () => {
    mockFetch(false);
    renderGuarded('/secret?tab=1');
    expect(await screen.findByText('LOGIN PAGE')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toBe('/login?redirect=%2Fsecret%3Ftab%3D1');
  });

  it('已登录用户渲染受保护内容', async () => {
    mockFetch(true);
    renderGuarded('/secret');
    expect(await screen.findByText('SECRET')).toBeInTheDocument();
  });

  it('启动续期中显示加载态（不闪现登录页）', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => undefined));
    renderGuarded('/secret');
    expect(screen.getByRole('status')).toBeInTheDocument(); // Spinner
    expect(screen.queryByText('LOGIN PAGE')).not.toBeInTheDocument();
  });
});
```

`apps/web/test/header.spec.tsx` 更新（在现有 4 个用例基础上）：
- 游客用例的角标断言改为：`expect(screen.queryByText('0')).not.toBeInTheDocument()`（0 件时隐藏）。
- 已登录用例 mock 增加 `'/api/cart': () => json({ items: [{ id: 'ci1', skuId: 's1', quantity: 2, specName: '奶油白', price: 399, stock: 48, productId: 'p1', nameI18n: { zh: '云感四件套', en: 'Cloud Set' }, imageUrl: null }], totalAmount: 798 })`；断言角标 `2`，并点击用户名后断言出现「我的订单」「个人中心」链接。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/protected-route.spec.tsx test/header.spec.tsx`
Expected: FAIL（模块缺失 / 角标仍为 0）。

- [ ] **Step 3: 实现**

`api/query-keys.ts`：按上文 Global Constraints 的代码块。

`api/cart.ts`：

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CartPublic } from '@gm/shared';
import { apiFetchAuthed } from './client.js';
import { queryKeys } from './query-keys.js';
import { useAuth } from '../auth/useAuth.js';

export function useCart() {
  const { status } = useAuth();
  return useQuery({
    queryKey: queryKeys.cart,
    queryFn: () => apiFetchAuthed<CartPublic>('/cart'),
    enabled: status === 'authed',
    staleTime: 30_000,
  });
}

export function useCartItemCount(): number {
  const { data } = useCart();
  return data?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
}

export function useUpdateCartItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, quantity }: { itemId: string; quantity: number }) =>
      apiFetchAuthed<CartPublic>(`/cart/items/${itemId}`, { method: 'PATCH', json: { quantity } }),
    onSuccess: (cart) => queryClient.setQueryData(queryKeys.cart, cart),
  });
}

export function useRemoveCartItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => apiFetchAuthed<void>(`/cart/items/${itemId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.cart }),
  });
}
```

`features/auth/ProtectedRoute.tsx`：按 Interfaces 契约实现（Spinner 用 `components/ui/Spinner`）。

`Header.tsx`：`const cartCount = useCartItemCount();`；用户下拉加两条 `<Link role="menuitem">`（不再使用 role=menu，保持 disclosure）：`我的订单 t('nav.orders')` → `/orders`、`个人中心 t('nav.account')` → `/account`、`退出登录`；购物车角标：

```tsx
{cartCount > 0 && (
  <span className="num absolute -top-1 -right-2 rounded-pill bg-brand px-1.5 text-[10px] font-semibold text-white">
    {cartCount > 99 ? '99+' : cartCount}
  </span>
)}
```

`PdpPage.tsx` 加购成功后失效购物车：

```ts
const queryClient = useQueryClient();
// addToCart 成功分支：
queryClient.setQueryData<CartPublic | undefined>(queryKeys.cart, undefined); // 或直接 invalidate
void queryClient.invalidateQueries({ queryKey: queryKeys.cart });
```

`i18n` 追加（zh / en）：

```ts
nav: { /* 既有 */ orders: '我的订单', account: '个人中心', favSoon: '收藏功能将在里程碑 7 开放' },
// en: orders: 'My Orders', account: 'My Account', favSoon: 'Favorites arrive in milestone 7'
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run test/protected-route.spec.tsx test/header.spec.tsx test/pdp-page.spec.tsx`
Expected: PASS（PDP 既有用例不回归）。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): protected routes and real cart badge"
```

---

### Task 2: 购物车页

**Files:**
- Create: `apps/web/src/features/cart/CartPage.tsx`, `.../CartItemRow.tsx`, `.../CartSummary.tsx`, `apps/web/test/cart-page.spec.tsx`
- Modify: `apps/web/src/router.tsx`（`/cart` → `<ProtectedRoute><CartPage/></ProtectedRoute>`）, `apps/web/src/i18n/zh-CN.ts`, `.../en-US.ts`（`cart` 段 + 删除 `stubs` 段）, Delete: `apps/web/src/features/stubs/CartStubPage.tsx`

**Interfaces:**
- Consumes: `useCart`/`useCartItemCount`/`useUpdateCartItem`/`useRemoveCartItem`；`Price`/`QuantityStepper`/`Button`/`EmptyState`/`Spinner`；`useToast`；`errorMessage`；`useNavigate`。
- Produces: `/cart` 页面（T4 从 `/checkout` 返回时复用 hooks）；router 挂载 `CartPage`。

- [ ] **Step 1: 写失败测试**

`apps/web/test/cart-page.spec.tsx`：

```tsx
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CartPage } from '../src/features/cart/CartPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };
const item = (over: Record<string, unknown> = {}) => ({
  id: 'ci1', skuId: 's1', quantity: 1, specName: '奶油白/1.8m', price: 399, stock: 10,
  productId: 'p1', nameI18n: { zh: '云感四件套', en: 'Cloud Set' }, imageUrl: null, ...over,
});
const cart = (items: unknown[], totalAmount = 399) => ({ items, totalAmount });

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
function LocationProbe() { const l = useLocation(); return <span data-testid="location">{l.pathname}{l.search}</span>; }

function mockFetch(handlers: Record<string, () => Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    const fragment = Object.keys(handlers).find((key) => url.includes(key));
    return fragment ? handlers[fragment]!() : json(cart([]), 200);
  });
}

function renderCart() {
  return render(
    <MemoryRouter initialEntries={['/cart']}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/cart" element={<CartPage />} />
              <Route path="/products" element={<div>PRODUCTS</div>} />
              <Route path="/checkout" element={<div>CHECKOUT</div>} />
            </Routes>
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('CartPage', () => {
  it('渲染条目、件数、合计；去结算跳 /checkout', async () => {
    mockFetch({ '/api/cart': () => json(cart([item({ quantity: 2 })], 798)) });
    renderCart();
    expect(await screen.findByText('云感四件套')).toBeInTheDocument();
    expect(screen.getByText('奶油白/1.8m')).toBeInTheDocument();
    expect(screen.getByText(/共 2 件商品/)).toBeInTheDocument();
    expect(screen.getAllByText('798.00').length).toBeGreaterThan(0);
    await userEvent.setup().click(screen.getByRole('button', { name: /去结算/ }));
    expect(await screen.findByText('CHECKOUT')).toBeInTheDocument();
  });

  it('数量加减 PATCH 更新购物车与合计（受库存上限钳制）', async () => {
    const fetchMock = mockFetch({
      '/api/cart/items/ci1': () => json(cart([item({ quantity: 2 })], 798)),
      '/api/cart': () => json(cart([item()], 399)),
    });
    renderCart();
    await screen.findByText('云感四件套');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'increase' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([i]) => String(i).includes('/api/cart/items/ci1'))).toBe(true),
    );
    const patch = fetchMock.mock.calls.find(([i]) => String(i).includes('/api/cart/items/ci1'))!;
    expect((patch[1] as RequestInit).method).toBe('PATCH');
    expect(JSON.parse(String((patch[1] as RequestInit).body))).toEqual({ quantity: 2 });
    await waitFor(() => expect(screen.getAllByText('798.00').length).toBeGreaterThan(0));
  });

  it('删除条目调用 DELETE 并展示空态', async () => {
    let removed = false;
    const fetchMock = mockFetch({
      '/api/cart/items/ci1': () => { removed = true; return new Response(null, { status: 204 }); },
      '/api/cart': () => json(removed ? cart([]) : cart([item()])),
    });
    renderCart();
    await screen.findByText('云感四件套');
    await userEvent.setup().click(screen.getByRole('button', { name: /删除/ }));
    await waitFor(() => expect(screen.getByText(/购物车还是空的/)).toBeInTheDocument());
    expect(fetchMock.mock.calls.some(([i, init]) => String(i).includes('/api/cart/items/ci1') && (init as RequestInit)?.method === 'DELETE')).toBe(true);
  });

  it('空购物车 → 空态 + 去逛逛', async () => {
    mockFetch({ '/api/cart': () => json(cart([])) });
    renderCart();
    expect(await screen.findByText(/购物车还是空的/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /去逛逛/ }));
    expect(await screen.findByText('PRODUCTS')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/cart-page.spec.tsx`
Expected: FAIL（模块缺失）。

- [ ] **Step 3: 实现**

`i18n` `cart` 段（zh / en 键一致）：
`title/titleEn/itemCount/empty/emptySub/goShopping/item/price/quantity/subtotal/action/remove/removed/goodsAmount/shipping/freeShipping/payable/checkout/loadFailed/updateFailed/removeFailed`（文案对照 prototype `cartTitle/cartEmpty/...`，如 `itemCount: '共 {{count}} 件商品'`、`checkout: '去结算'`、`freeShipping: '免运费'`）。

`CartPage` 要点：
1. `useCart()`；`isPending` → 居中 Spinner；`isError` → `EmptyState title={t('cart.loadFailed')} action={重试}`。
2. `items.length===0` → `EmptyState title={t('cart.empty')} description={t('cart.emptySub')} action={<Button onClick={()=>navigate('/products')}>{t('cart.goShopping')}</Button>}`。
3. 头部：`<h1>{t('cart.title')}</h1>` + 英文小字 + `t('cart.itemCount', { count })`（count=sum quantity）。
4. 列表：`CartItemRow item`（缩略图 → `/products/:id`；名称按当前语言取 `nameI18n`；`specName`；`Price price`；`QuantityStepper value={item.quantity} min={1} max={Math.min(99, item.stock)} onChange={(q)=>update.mutate({itemId:item.id, quantity:q})}`；小计 `<Price value={item.price*item.quantity}/>`；删除按钮 `aria-label={`${t('cart.remove')} ${name}`}`）。
5. `CartSummary`：商品金额 `<Price totalAmount>`、运费 `t('cart.freeShipping')`、应付 `<Price totalAmount>`、`<Button onClick={()=>navigate('/checkout')}>{t('cart.checkout')}</Button>`。
6. mutation 失败：`useEffect` 或 mutation callback 中 `toast.show(errorMessage(i18n.language, code), 'danger')`（`ApiError.code` 兜底 `INTERNAL_ERROR`）。
7. 删除成功 toast `t('cart.removed')`（可省略，若实现则测试不冲突）。

`router.tsx`：`/cart` 换成受保护 `CartPage`；删除 `CartStubPage` 文件与 `stubs` i18n 段（确认无其他引用后删除）。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: 新用例 PASS，全量不回归（`header` 的游客角标断言已在上任务更新）。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): cart page with quantity and removal"
```

---

### Task 3: 收货地址 CRUD + 个人中心页

**Files:**
- Create: `apps/web/src/api/addresses.ts`, `apps/web/src/components/address/AddressForm.tsx`, `apps/web/src/features/account/AccountPage.tsx`, `.../AddressList.tsx`, `apps/web/test/account-page.spec.tsx`
- Modify: `apps/web/src/router.tsx`（`/account` 受保护）, `apps/web/src/i18n/zh-CN.ts`, `.../en-US.ts`（`account` 段）

**Interfaces:**
- Consumes: `createAddressSchema`/`updateAddressSchema`/`AddressPublic`（`@gm/shared`）；`useAuth`；`Input`/`Button`/`Toast`/`Spinner`/`EmptyState`；`errorMessage`。
- Produces:
  - `useAddresses()` → `GET /addresses`；`useCreateAddress()` → `POST`；`useUpdateAddress()` → `PATCH /addresses/:id`；`useDeleteAddress()` → `DELETE`（204）；每个 mutation 成功 `invalidateQueries(queryKeys.addresses)`。
  - `<AddressForm open onClose initial?: AddressPublic onSaved?>`：RHF + `zodResolver(initial ? updateAddressSchema : createAddressSchema)`；字段 `receiverName/phone/province/city/district/detail/isDefault`；提交成功 toast + `onClose`；`role="dialog" aria-modal`.
  - `<AccountPage>`：侧栏（头像首字、昵称、菜单：我的订单→`/orders`、收货地址（当前）、收藏夹（toast `nav.favSoon`）、账号安全（静态 email + 退出登录））+ 主区地址列表 + 添加/编辑/删除。
  - `<AddressList addresses onEdit>`：默认地址 Badge `t('account.default')`、地址全文、编辑/删除按钮（删除前 `window.confirm(t('account.deleteConfirm'))`）。

- [ ] **Step 1: 写失败测试**

`apps/web/test/account-page.spec.tsx`：

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountPage } from '../src/features/account/AccountPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: '阿明', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };
const address = (over: Record<string, unknown> = {}) => ({
  id: 'a1', receiverName: '张三', phone: '13800138000', province: '浙江省', city: '杭州市',
  district: '西湖区', detail: '文一西路 100 号', isDefault: true, ...over,
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function mockFetch(handlers: Record<string, () => Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    const fragment = Object.keys(handlers).find((key) => url.includes(key));
    return fragment ? handlers[fragment]!() : json([]);
  });
}

function renderAccount() {
  return render(
    <MemoryRouter initialEntries={['/account']}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ToastProvider>
            <AccountPage />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('AccountPage', () => {
  it('渲染用户信息与地址列表（默认地址标记）', async () => {
    mockFetch({ '/api/addresses': () => json([address()]) });
    renderAccount();
    expect(await screen.findByText('张三')).toBeInTheDocument();
    expect(screen.getByText(/文一西路 100 号/)).toBeInTheDocument();
    expect(screen.getByText('默认')).toBeInTheDocument();
  });

  it('新增地址：提交 POST /api/addresses 并刷新列表', async () => {
    let created = false;
    const fetchMock = mockFetch({
      '/api/addresses': () => json(created ? [address(), address({ id: 'a2', receiverName: '李四', isDefault: false })] : []),
    });
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method === 'POST' && String(input).includes('/api/addresses')) {
        created = true;
        return json(address({ id: 'a2', receiverName: '李四' }), 201);
      }
      return original(input, init);
    });
    renderAccount();
    await screen.findByText(/还没有收货地址/);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /添加新地址/ }));
    await user.type(screen.getByLabelText(/收货人/), '李四');
    await user.type(screen.getByLabelText(/手机号/), '13900139000');
    await user.type(screen.getByLabelText(/^省/), '浙江省');
    await user.type(screen.getByLabelText(/^市/), '杭州市');
    await user.type(screen.getByLabelText(/区\/县/), '西湖区');
    await user.type(screen.getByLabelText(/详细地址/), '文一西路 200 号');
    await user.click(screen.getByRole('button', { name: /保存/ }));
    await waitFor(() => expect(screen.getByText('李四')).toBeInTheDocument());
    expect(fetchMock.mock.calls.some(([i, init]) => String(i).includes('/api/addresses') && (init as RequestInit)?.method === 'POST')).toBe(true);
  });

  it('编辑与删除地址：PATCH / DELETE 调用', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fetchMock = mockFetch({ '/api/addresses': () => json([address()]) });
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/addresses/a1') && init?.method === 'PATCH') return json({ ...address(), receiverName: '张三丰' });
      if (url.includes('/api/addresses/a1') && init?.method === 'DELETE') return new Response(null, { status: 204 });
      return original(input, init);
    });
    renderAccount();
    await screen.findByText('张三');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /编辑/ }));
    const receiver = screen.getByLabelText(/收货人/);
    await user.clear(receiver);
    await user.type(receiver, '张三丰');
    await user.click(screen.getByRole('button', { name: /保存/ }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([i, init]) => String(i).includes('/api/addresses/a1') && (init as RequestInit)?.method === 'PATCH')).toBe(true),
    );
    await user.click(screen.getByRole('button', { name: /删除/ }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([i, init]) => String(i).includes('/api/addresses/a1') && (init as RequestInit)?.method === 'DELETE')).toBe(true),
    );
  });
});
```

> 注：测试中「新增」用例的 POST 断言写法以实际实现细节为准（实现时保证 body 含完整字段与 `isDefault`），可精简掉过度复杂的 mock 包装。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/account-page.spec.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现**

`api/addresses.ts`：四个 hooks（queryKey `queryKeys.addresses`；mutation 成功后 invalidate；`apiFetchAuthed<AddressPublic[]>('/addresses')`、`POST` json 入参、`PATCH /addresses/${id}`、`DELETE` 204）。

`i18n` `account` 段（zh/en 键一致）：
`title/profile/menuOrders/menuAddress/menuFavorites/menuSecurity/addressTitle/addressSub/addAddress/edit/delete/default/setDefault/receiverName/phone/province/city/district/detail/save/saving/cancel/deleteConfirm/added/updated/deleted/saveFailed/deleteFailed/empty/emptySub/loadFailed/favoritesSoon/securityTitle/email/logout/formTitleCreate/formTitleEdit/fieldInvalid`
（文案对照 prototype：`accountTitle 收货地址`、`accountSub 管理你的收货信息`、`accountAdd 添加新地址`、`accountEdit 编辑`、`accountDelete 删除`、`accountMenuOrders 我的订单` 等）。

`AddressForm` 要点：
- `useForm<CreateAddressInput>({ resolver: zodResolver(initial ? updateAddressSchema : createAddressSchema), defaultValues })`。
- 字段错误显示 `t('account.fieldInvalid')`（共享 schema 的 zod 默认 message 为英文，统一本地化兜底）；root 错误用 `errorMessage(i18n.language, code)`。
- 提交：`initial ? update.mutateAsync({ id: initial.id, input }) : create.mutateAsync(input)`；成功后 `toast.show(t(initial ? 'account.updated' : 'account.added'))`、`onSaved?.()`、`onClose()`；失败 toast danger。
- `isDefault` 用原生 checkbox + label（`t('account.setDefault')`）。
- 弹层：`fixed inset-0 z-50 flex items-center justify-center bg-black/40` + `role="dialog" aria-modal="true" aria-label={title}`。

`AccountPage` 要点：
- 侧栏：头像取 `user.name.slice(0,1)`、昵称、菜单按钮（我的订单 `navigate('/orders')`；收藏夹 `toast.show(t('nav.favSoon'))`；账号安全滚动到静态区）；主区标题 + 地址列表 + 添加按钮；`AddressList` 默认地址 `Badge tone="green"`；删除前 `window.confirm`。
- 账号安全静态区：`t('account.email')` + `user.email`、退出登录按钮 `signOut()` 后 `navigate('/')`（或 `replace`）。
- **不渲染「编辑资料」**（后端无接口，避免假按钮）。

`router.tsx`：`/account` → `<ProtectedRoute><AccountPage/></ProtectedRoute>`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: 新用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): account page with address crud"
```

---

### Task 4: 确认订单页（地址选择 + 下单）

**Files:**
- Create: `apps/web/src/api/orders.ts`（本任务仅 `useCreateOrder`）, `apps/web/src/features/checkout/CheckoutPage.tsx`, `.../CheckoutAddress.tsx`, `.../CheckoutGoods.tsx`, `.../CheckoutSummary.tsx`, `apps/web/test/checkout-page.spec.tsx`
- Modify: `apps/web/src/router.tsx`（`/checkout` 受保护）, `apps/web/src/i18n/zh-CN.ts`, `.../en-US.ts`（`checkout` 段）

**Interfaces:**
- Consumes: `useCart`、`useAddresses`、`AddressForm`（T3）、`useCreateOrder`、`createOrderSchema`/`CreateOrderInput`（`@gm/shared`）。
- Produces:
  - `useCreateOrder()`：`mutationFn(input: CreateOrderInput)` → `POST /orders` → `OrderDetail`；`onSuccess`：`setQueryData(queryKeys.order(order.id), order)`、invalidate `cart` 与 `ordersRoot`。
  - `/checkout` 页面：地址选择（默认地址自动选中）、商品清单、金额汇总、提交按钮；下单成功 `navigate(`/orders/${order.id}`, { replace: true })`。
  - 订单列表/详情 hooks 由 T5/T6 追加到同一文件。

- [ ] **Step 1: 写失败测试**

`apps/web/test/checkout-page.spec.tsx`：

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CheckoutPage } from '../src/features/checkout/CheckoutPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };
const ADDRESS = { id: 'a1', receiverName: '张三', phone: '13800138000', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号', isDefault: true };
const CART = {
  items: [{ id: 'ci1', skuId: 's1', quantity: 2, specName: '奶油白', price: 399, stock: 10, productId: 'p1', nameI18n: { zh: '云感四件套', en: 'Cloud Set' }, imageUrl: null }],
  totalAmount: 798,
};
const ORDER = {
  id: 'o1', orderNo: 'GM202611160001', status: 'PENDING_PAYMENT', totalAmount: 798, addressSnapshot: ADDRESS,
  createdAt: '2026-11-16T00:00:00.000Z', paidAt: null, shippedAt: null, completedAt: null, cancelDeadline: null,
  items: [{ id: 'oi1', skuId: 's1', productId: 'p1', productNameSnapshot: '云感四件套', skuSpecSnapshot: '奶油白', priceSnapshot: 399, quantity: 2, imageUrlSnapshot: null }],
  history: [{ id: 'h1', fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'USER', note: null, createdAt: '2026-11-16T00:00:00.000Z' }],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
function LocationProbe() { const l = useLocation(); return <span data-testid="location">{l.pathname}{l.search}</span>; }

function mockFetch(extra: Record<string, () => Response> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    // extra 优先于默认响应，便于单测覆盖地址/订单等分支
    const fragment = Object.keys(extra).find((key) => url.includes(key));
    if (fragment) return extra[fragment]!();
    if (url.includes('/api/cart')) return json(CART);
    if (url.includes('/api/addresses')) return json([ADDRESS]);
    return json({});
  });
}

function renderCheckout() {
  return render(
    <MemoryRouter initialEntries={['/checkout']}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/orders/:id" element={<div>ORDER DETAIL ROUTE</div>} />
            </Routes>
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('CheckoutPage', () => {
  it('默认地址自动选中；渲染商品清单与应付金额', async () => {
    mockFetch();
    renderCheckout();
    expect(await screen.findByText('文一西路 100 号', { exact: false })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /张三/ })).toBeChecked();
    expect(screen.getByText('云感四件套')).toBeInTheDocument();
    expect(screen.getAllByText('798.00').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /提交订单/ })).toBeEnabled();
  });

  it('提交订单 POST /api/orders 并跳转订单详情', async () => {
    const fetchMock = mockFetch({ '/api/orders': () => json(ORDER, 201) });
    renderCheckout();
    await screen.findByText('云感四件套');
    await userEvent.setup().click(screen.getByRole('button', { name: /提交订单/ }));
    expect(await screen.findByText('ORDER DETAIL ROUTE')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([i, init]) => String(i).includes('/api/orders') && (init as RequestInit)?.method === 'POST')).toBe(true);
    const call = fetchMock.mock.calls.find(([i, init]) => String(i).includes('/api/orders') && (init as RequestInit)?.method === 'POST')!;
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ addressId: 'a1', items: [{ skuId: 's1', quantity: 2 }] });
    expect(screen.getByTestId('location').textContent).toBe('/orders/o1');
  });

  it('无地址时提交禁用并提示先添加地址', async () => {
    mockFetch({ '/api/addresses': () => json([]) });
    renderCheckout();
    expect(await screen.findByText(/还没有收货地址/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /提交订单/ })).toBeDisabled();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/checkout-page.spec.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现**

`api/orders.ts`（本任务部分）：

```ts
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CreateOrderInput, OrderDetail } from '@gm/shared';
import { apiFetchAuthed } from './client.js';
import { queryKeys } from './query-keys.js';

export function useCreateOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateOrderInput) =>
      apiFetchAuthed<OrderDetail>('/orders', { method: 'POST', json: input }),
    onSuccess: (order) => {
      queryClient.setQueryData(queryKeys.order(order.id), order);
      void queryClient.invalidateQueries({ queryKey: queryKeys.cart });
      void queryClient.invalidateQueries({ queryKey: queryKeys.ordersRoot });
    },
  });
}
```

`CheckoutPage` 要点：
1. `useCart()` + `useAddresses()`；两者 pending → Spinner；cart 空 → `EmptyState t('checkout.emptyCart') + 去逛逛`。
2. 步骤条：`1 确认订单（active）— 2 支付 — 3 完成`（支付/完成仅展示，不跳转）。
3. 地址区：`useState<string | null>(selectedAddressId)`；地址加载后未选则默认选 `isDefault` 或第一条（`useEffect`）；`CheckoutAddress`（原生 `<input type="radio" name="address">`，label 含收货人/电话/完整地址；默认地址 Badge）+「添加新地址」按钮打开 `AddressForm`，保存后自动选中新地址。
4. 商品清单 `CheckoutGoods`：购物车条目（图/名/规格/单价/数量/小计）。
5. 汇总 `CheckoutSummary`：商品金额 `<Price totalAmount>`、运费 `t('checkout.freeShipping')`、应付 `<Price totalAmount>`（不做优惠行，M7）。
6. 提交：无地址 → 按钮 disabled 且提示 `t('checkout.noAddress')`；否则 `createOrder.mutate({ addressId, items: cart.items.map(i => ({ skuId: i.skuId, quantity: i.quantity })) }, { onSuccess: (o) => { toast.show(t('checkout.submitted')); navigate(`/orders/${o.id}`, { replace: true }); }, onError: (e) => toast.show(errorMessage(i18n.language, e instanceof ApiError ? e.code : 'INTERNAL_ERROR'), 'danger') })`。
7. **不渲染**买家备注（后端无字段）。

`i18n` `checkout` 段：`title/stepsLabel/stepConfirm/stepPay/stepDone/address/addAddress/noAddress/addressRequired/goods/goodsAmount/shipping/freeShipping/payable/submit/submitting/submitted/emptyCart/goShopping/loadFailed/deadlineHint`（zh/en 键一致）。

`router.tsx`：`/checkout` → `<ProtectedRoute><CheckoutPage/></ProtectedRoute>`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: 新用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): checkout page with address selection and order submit"
```

---

### Task 5: 订单列表页

**Files:**
- Create: `apps/web/src/lib/format.ts`, `apps/web/src/features/orders/OrdersPage.tsx`, `.../OrderStatusBadge.tsx`, `apps/web/test/orders-page.spec.tsx`
- Move: `apps/web/src/features/plp/Pagination.tsx` → `apps/web/src/components/ui/Pagination.tsx`（更新 PLP import）
- Modify: `apps/web/src/api/orders.ts`（+`useOrders`）, `apps/web/src/router.tsx`（`/orders` 受保护）, `apps/web/src/i18n/zh-CN.ts`, `.../en-US.ts`（`orders` 段基础键）

**Interfaces:**
- Consumes: `OrderListQuery`/`OrderListItem`/`ORDER_STATUSES`（`@gm/shared`）；`Pagination`；`formatDateTime`；`Price`/`Badge`/`EmptyState`/`Spinner`/`Button`。
- Produces:
  - `formatDateTime(iso: string, lang: string): string`（`Intl.DateTimeFormat`，zh-CN/en-US，`year/month/day/hour/minute`）
  - `useOrders(params: OrderListQuery): UseQueryResult<{ items: OrderListItem[]; total: number; page: number; limit: number }>`（`GET /orders?page&limit&status`，queryKey `queryKeys.orders(params)`，`staleTime: 30_000`）
  - `<OrderStatusBadge status={OrderStatus}/>`（状态 → tone：PENDING_PAYMENT amber、PAID blue、SHIPPED blue、COMPLETED green、CANCELLED gray、REFUNDING/REFUNDED gray）
  - `/orders` 页面：状态 tab（role=tab，写 `?status=` 并重置 `page=1`）+ 订单卡列表 + 分页 + 空态

- [ ] **Step 1: 写失败测试**

`apps/web/test/orders-page.spec.tsx`：

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdersPage } from '../src/features/orders/OrdersPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };
const order = (over: Record<string, unknown> = {}) => ({
  id: 'o1', orderNo: 'GM202611160001', status: 'PENDING_PAYMENT', totalAmount: 798,
  createdAt: '2026-11-16T08:30:00.000Z',
  items: [{ id: 'oi1', skuId: 's1', productId: 'p1', productNameSnapshot: '云感四件套', skuSpecSnapshot: '奶油白/1.8m', priceSnapshot: 399, quantity: 2, imageUrlSnapshot: null }],
  ...over,
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
function LocationProbe() { const l = useLocation(); return <span data-testid="location">{l.pathname}{l.search}</span>; }

function mockFetch(extra: Record<string, () => Response> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    if (url.includes('/api/orders')) return json({ items: [order()], total: 1, page: 1, limit: 10 });
    const fragment = Object.keys(extra).find((key) => url.includes(key));
    return fragment ? extra[fragment]!() : json({});
  });
}

function renderOrders(initial = '/orders') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/orders/:id" element={<div>ORDER DETAIL</div>} />
            </Routes>
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('OrdersPage', () => {
  it('渲染订单卡（单号/状态/件数/合计）并可进入详情', async () => {
    mockFetch();
    renderOrders();
    expect(await screen.findByText('GM202611160001')).toBeInTheDocument();
    expect(screen.getByText('待付款')).toBeInTheDocument();
    expect(screen.getByText(/共 2 件商品/)).toBeInTheDocument();
    expect(screen.getAllByText('798.00').length).toBeGreaterThan(0);
    await userEvent.setup().click(screen.getByRole('link', { name: /查看详情/ }));
    expect(await screen.findByText('ORDER DETAIL')).toBeInTheDocument();
  });

  it('状态 tab 写 URL 并带 status 请求；空态展示', async () => {
    const fetchMock = mockFetch();
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/orders') && url.includes('status=PAID')) {
        return json({ items: [], total: 0, page: 1, limit: 10 });
      }
      return original(input);
    });
    renderOrders('/orders?status=PAID');
    expect(await screen.findByText(/暂无相关订单/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('tab', { name: '全部' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/orders'));
    expect(await screen.findByText('GM202611160001')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/orders-page.spec.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现**

`lib/format.ts`：`formatDateTime`（zh → `zh-CN`，en → `en-US`；`2-digit` 月日时分 + numeric 年）。

`api/orders.ts` 追加：

```ts
export function useOrders(params: OrderListQuery) {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page));
  qs.set('limit', String(params.limit));
  if (params.status) qs.set('status', params.status);
  return useQuery({
    queryKey: queryKeys.orders(params),
    queryFn: () => apiFetchAuthed<{ items: OrderListItem[]; total: number; page: number; limit: number }>(`/orders?${qs.toString()}`),
    staleTime: 30_000,
  });
}
```

`Pagination` 移动：`git mv` 后更新 PLP 与订单列表 import；组件 API 不变。

`OrdersPage` 要点：
1. `useSearchParams()`：`status`（合法 `ORDER_STATUSES` 之一，否则 undefined）、`page`（正整数）、`limit=10`。
2. 头部：标题/副标题；状态 tabs：`全部` + `PENDING_PAYMENT/PAID/SHIPPED/COMPLETED/CANCELLED`（`role="tab"`、`aria-selected`；点击 `updateParams({status})` 并删 `page`）。
3. 列表：卡片含 `订单号 {orderNo}`、`formatDateTime(createdAt)`、`<OrderStatusBadge/>`、商品缩略图行（名称/规格/×数量）、`t('orders.itemsCount', { count })`、`<Price totalAmount>`、`<Link to={`/orders/${id}`}>{t('orders.detail')}</Link>`。
4. `isPending` Spinner；`isError` EmptyState + 重试；空 → `EmptyState t('orders.empty')/emptySub`；分页 `<Pagination page totalPages=ceil(total/limit) onChange>`。
5. i18n `orders` 基础键：`title/sub/tabAll/tabPendingPayment/tabPaid/tabShipped/tabCompleted/tabCancelled/statusPendingPayment/statusPaid/statusShipped/statusCompleted/statusCancelled/statusRefunding/statusRefunded/orderNo/createdAt/itemsCount/total/detail/empty/emptySub/loadFailed/backToList`。

`router.tsx`：`/orders` → `<ProtectedRoute><OrdersPage/></ProtectedRoute>`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: 新用例 PASS，全量不回归（PLP 用例在 Pagination 移动后仍过）。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): orders list page with status tabs"
```

---

### Task 6: 订单详情页（渲染）

**Files:**
- Create: `apps/web/src/features/orders/OrderDetailPage.tsx`, `.../OrderTimeline.tsx`, `.../address-snapshot.ts`, `apps/web/test/order-detail.spec.tsx`
- Modify: `apps/web/src/api/orders.ts`（+`useOrder`）, `apps/web/src/router.tsx`（`/orders/:id` 受保护）, `apps/web/src/i18n/zh-CN.ts`, `.../en-US.ts`（`orders` 段追加详情键）

**Interfaces:**
- Consumes: `OrderDetail`/`OrderStatus`/`OrderHistoryPublic`（`@gm/shared`）；`formatDateTime`；`Price`/`Badge`/`EmptyState`/`Spinner`/`Button`。
- Produces:
  - `useOrder(id: string): UseQueryResult<OrderDetail>`（`GET /orders/:id`，`enabled: id.length>0`，queryKey `queryKeys.order(id)`）
  - `parseAddressSnapshot(value: unknown): { receiverName?: string; phone?: string; province?: string; city?: string; district?: string; detail?: string } | null`
  - `<OrderTimeline history={OrderHistoryPublic[]}/>`（按时间正序：状态文案 + `formatDateTime`；`toStatus` → `t('orders.statusXxx')`）
  - `<OrderDetailPage>`：返回列表、状态区（徽标 + 状态副文案 + PENDING_PAYMENT 截止提示）、地址卡、商品清单（快照字段）、金额明细（商品金额/运费免运费/实付）、时间线。**本任务只渲染，不放下单操作按钮**（T7 接线）。

- [ ] **Step 1: 写失败测试**

`apps/web/test/order-detail.spec.tsx`：

```tsx
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderDetailPage } from '../src/features/orders/OrderDetailPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };
const ORDER = {
  id: 'o1', orderNo: 'GM202611160001', status: 'PENDING_PAYMENT', totalAmount: 798,
  addressSnapshot: { receiverName: '张三', phone: '13800138000', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号' },
  createdAt: '2026-11-16T08:30:00.000Z', paidAt: null, shippedAt: null, completedAt: null,
  cancelDeadline: '2026-11-16T09:00:00.000Z',
  items: [{ id: 'oi1', skuId: 's1', productId: 'p1', productNameSnapshot: '云感四件套', skuSpecSnapshot: '奶油白/1.8m', priceSnapshot: 399, quantity: 2, imageUrlSnapshot: null }],
  history: [{ id: 'h1', fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'USER', note: null, createdAt: '2026-11-16T08:30:00.000Z' }],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function mockFetch(overrides: Record<string, () => Response> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    const fragment = Object.keys(overrides).find((key) => url.includes(key));
    if (fragment) return overrides[fragment]!();
    return json(ORDER);
  });
}

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={['/orders/o1']}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/orders/:id" element={<OrderDetailPage />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('OrderDetailPage', () => {
  it('渲染单号/状态/地址/商品/金额/时间线/支付截止提示', async () => {
    mockFetch();
    renderDetail();
    expect(await screen.findByText('GM202611160001')).toBeInTheDocument();
    expect(screen.getAllByText('待付款').length).toBeGreaterThan(0);
    expect(screen.getByText(/文一西路 100 号/)).toBeInTheDocument();
    expect(screen.getByText('云感四件套')).toBeInTheDocument();
    expect(screen.getByText('奶油白/1.8m')).toBeInTheDocument();
    expect(screen.getAllByText('798.00').length).toBeGreaterThan(0);
    expect(screen.getByText('提交订单')).toBeInTheDocument();
    expect(screen.getByText(/前完成支付/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/order-detail.spec.tsx`
Expected: FAIL。

- [ ] **Step 3: 实现**

`address-snapshot.ts`：按 producer 契约安全解析（非对象 → null；仅取 string 字段）。

`useOrder`：

```ts
export function useOrder(id: string) {
  return useQuery({
    queryKey: queryKeys.order(id),
    queryFn: () => apiFetchAuthed<OrderDetail>(`/orders/${id}`),
    enabled: id.length > 0,
    staleTime: 30_000,
  });
}
```

`OrderDetailPage` 要点：
1. `useParams<{id}>`；`useOrder(id)`；pending → Spinner；error → `EmptyState t('orders.detailLoadFailed') + 重试`。
2. 顶部：`← t('orders.backToList')`（`Link to="/orders"`）；单号 + `<OrderStatusBadge/>`；状态副文案：`subPendingPayment/subPaid/subShipped/subCompleted/subCancelled`（按 status 映射）；PENDING_PAYMENT 且有 `cancelDeadline` → `t('orders.deadline', { time: formatDateTime(cancelDeadline, lang) })`。
3. 地址卡：`parseAddressSnapshot(order.addressSnapshot)` 字段拼接。
4. 商品清单：`items` 快照（`productNameSnapshot`/`skuSpecSnapshot`/`priceSnapshot`/`quantity`/`imageUrlSnapshot`），行小计 `<Price priceSnapshot*quantity>`。
5. 金额明细：商品金额 `<Price totalAmount>`、运费 `t('orders.freeShipping')`、实付 `<Price totalAmount>`（不做优惠行）。
6. `<OrderTimeline history={order.history}/>`：`toStatus` → `t('orders.stepPlaced/stepPaid/...')`（映射：PENDING_PAYMENT→提交订单、PAID→支付成功、SHIPPED→商品发货、COMPLETED→确认收货、CANCELLED→订单已取消）+ 时间。
7. i18n 追加：`address/goods/amount/timeline/goodsAmount/shipping/freeShipping/payable/deadline/subPendingPayment/subPaid/subShipped/subCompleted/subCancelled/stepPlaced/stepPaid/stepShipped/stepDone/stepCancelled/detailLoadFailed`。

`router.tsx`：`/orders/:id` → `<ProtectedRoute><OrderDetailPage/></ProtectedRoute>`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: 新用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): order detail page with timeline"
```

---

### Task 7: 订单操作（取消 / 确认收货 / 去支付占位）

**Files:**
- Modify: `apps/web/src/api/orders.ts`（+`useCancelOrder`/`useConfirmReceipt`）, `apps/web/src/features/orders/OrderDetailPage.tsx`, `apps/web/test/order-detail.spec.tsx`

**Interfaces:**
- Consumes: T6 的 `useOrder`/页面结构；`errorMessage`；`useToast`；`ORDER_STATUSES`。
- Produces:
  - `useCancelOrder()`：`mutationFn(id)` → `POST /orders/:id/cancel` → `OrderDetail`；onSuccess `setQueryData(queryKeys.order(id), order)` + invalidate `ordersRoot`
  - `useConfirmReceipt()`：`mutationFn(id)` → `POST /orders/:id/confirm-receipt` → `OrderDetail`；同上
  - 详情页操作区：`PENDING_PAYMENT` → `取消订单`（`window.confirm(t('orders.cancelConfirm'))` 确认）+ `去支付`（toast `t('orders.paySoon')`，M4 前占位）；`SHIPPED` → `确认收货`（`window.confirm(t('orders.receiveConfirm'))`）；其余状态无操作按钮。
  - 成功后 toast（`cancelSuccess`/`receiveSuccess`），失败 toast danger（`errorMessage`，如 409 `ORDER_ILLEGAL_TRANSITION`）。

- [ ] **Step 1: 写失败测试（追加到 order-detail.spec.tsx）**

```tsx
  it('PENDING_PAYMENT：取消订单调用 POST /cancel 并刷新状态', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const cancelled = { ...ORDER, status: 'CANCELLED', cancelDeadline: null, history: [...ORDER.history, { id: 'h2', fromStatus: 'PENDING_PAYMENT', toStatus: 'CANCELLED', operator: 'USER', note: null, createdAt: '2026-11-16T08:40:00.000Z' }] };
    const fetchMock = mockFetch({ '/api/orders/o1/cancel': () => json(cancelled) });
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).includes('/api/orders/o1/cancel')) {
        expect((init as RequestInit).method).toBe('POST');
        return json(cancelled);
      }
      return original(input, init);
    });
    renderDetail();
    await screen.findByText('GM202611160001');
    await userEvent.setup().click(screen.getByRole('button', { name: /取消订单/ }));
    await waitFor(() => expect(screen.getByText('订单已取消')).toBeInTheDocument());
  });

  it('PENDING_PAYMENT：去支付为里程碑 4 占位 toast', async () => {
    mockFetch();
    renderDetail();
    await screen.findByText('GM202611160001');
    await userEvent.setup().click(screen.getByRole('button', { name: /去支付/ }));
    expect(await screen.findByText(/里程碑 4/)).toBeInTheDocument();
  });

  it('SHIPPED：确认收货调用 confirm-receipt', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const shipped = { ...ORDER, status: 'SHIPPED', cancelDeadline: null };
    const received = { ...shipped, status: 'COMPLETED', completedAt: '2026-11-16T10:00:00.000Z', history: [...ORDER.history, { id: 'h2', fromStatus: 'SHIPPED', toStatus: 'COMPLETED', operator: 'USER', note: null, createdAt: '2026-11-16T10:00:00.000Z' }] };
    const fetchMock = mockFetch();
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/orders/o1') && !url.includes('confirm-receipt')) return json(shipped);
      if (url.includes('/api/orders/o1/confirm-receipt')) {
        expect((init as RequestInit).method).toBe('POST');
        return json(received);
      }
      return original(input, init);
    });
    renderDetail();
    await screen.findByText('GM202611160001');
    await userEvent.setup().click(screen.getByRole('button', { name: /确认收货/ }));
    await waitFor(() => expect(screen.getByText('已确认收货')).toBeInTheDocument());
  });
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/order-detail.spec.tsx`
Expected: 新增 3 用例 FAIL（无按钮/hooks）。

- [ ] **Step 3: 实现**

`api/orders.ts` 追加两个 mutation（结构同 `useCreateOrder` 的 onSuccess 收口；invalidate `queryKeys.ordersRoot`）。

`OrderDetailPage` 操作区（渲染在状态区/汇总区附近）：

```tsx
{order.status === 'PENDING_PAYMENT' && (
  <div className="flex gap-3">
    <Button variant="secondary" onClick={() => toast.show(t('orders.paySoon'))}>{t('orders.payNow')}</Button>
    <Button variant="secondary" onClick={handleCancel} loading={cancel.isPending}>{t('orders.cancel')}</Button>
  </div>
)}
{order.status === 'SHIPPED' && (
  <Button onClick={handleReceive} loading={receive.isPending}>{t('orders.confirmReceipt')}</Button>
)}
```

`handleCancel`：`if (!window.confirm(t('orders.cancelConfirm'))) return;` → `cancel.mutate(order.id, { onSuccess: () => toast.show(t('orders.cancelSuccess')), onError: (e) => toast.show(errorMessage(...), 'danger') })`；`handleReceive` 同构。

i18n 追加：`payNow/paySoon/cancel/cancelConfirm/cancelSuccess/cancelFailed/confirmReceipt/receiveConfirm/receiveSuccess/receiveFailed`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run test/order-detail.spec.tsx`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): order cancel and confirm receipt actions"
```

---

### Task 8: README + 全量回归

**Files:**
- Modify: `README.md`（前端段增补购物车/结算/订单/个人中心演示路径；里程碑进度更新为 M3 前端完成）

- [ ] **Step 1: README 增补**

在「前端（apps/web）」段追加：

```markdown
- 演示闭环：登录 → 商品详情选规格加购 → 购物车（改数量/删除）→ 确认订单（选/加地址，提交）→ 订单列表/详情（取消、确认收货）→ 个人中心（地址管理）。
- 支付页与支付动作归里程碑 4；优惠/收藏/评价为二期元素。
```

- [ ] **Step 2: 全量回归**

Run:
```powershell
pnpm --filter @gm/shared build
pnpm --filter @gm/web exec tsc --noEmit
pnpm test
pnpm lint
pnpm build
```
Expected: shared 7 / api 82 / web 全部 PASS；tsc 无错；lint 无错；build 成功（`apps/web/dist`）。

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: m3 frontend demo flow and regression"
```

---

## Self-Review 记录

- **Spec 覆盖**：§11 买家端页面（购物车✓ T2、确认订单✓ T4、订单列表/详情✓ T5–T7、个人中心+地址管理✓ T3；支付页归 M4 明确排除）；§10 i18n（新增 4 段双语 + parity 测试守卫）；§12 错误处理（信封码→共享词典 + toast）；§13 测试（Vitest+RTL、mock fetch）。
- **占位符扫描**：无 TBD/TODO；「支付占位 toast」「收藏 toast」是 spec/里程碑边界明确要求的显式行为。
- **类型一致性**：`useCart`/`useCartItemCount`（T1）被 T2/T4/Header 复用；`useAddresses`/`AddressForm`（T3）被 T4 复用；`useOrders`/`OrderStatusBadge`/`formatDateTime`（T5）被 T6/T7 复用；`useOrder`/`parseAddressSnapshot`（T6）被 T7 扩展；`queryKeys`（T1）贯穿全部 mutation 的缓存收口；`CreateOrderInput`/`OrderListQuery`/`AddressPublic`/`CartPublic`/`OrderDetail` 全部来自 `@gm/shared` 现有导出，无重定义。
- **后端事实核对**：地址/sku/金额/快照字段与 `apps/api/src/{addresses,cart,orders}` + `packages/shared/src/schemas` 一致；`POST /orders` 的 items 显式传参、地址归属校验、库存不足错误码、取消回滚库存、确认收货仅 SHIPPED 均已确认。
- **已知取舍（记录不实现）**：购物车整单结算（不勾选）；结算页无买家备注（后端无字段）；运费恒 0（后端未建模）；订单详情支付动作占位（M4）；收藏/优惠/评价（M7）；REFUNDING/REFUNDED 状态翻译保留但不展示筛选 tab。
