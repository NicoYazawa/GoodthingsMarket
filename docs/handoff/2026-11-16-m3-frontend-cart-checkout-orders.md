# 交接文档 — GoodthingsMarket M3 前端：购物车 / 结算 / 订单 / 个人中心（已完成）

**更新时间**：2026-11-16
**当前分支**：`feature/m3-frontend-cart-checkout-orders`（基于 `master` @ `f728cbb`，领先 12 个提交，0 落后）
**实现计划**：`docs/superpowers/plans/2026-11-16-milestone-3-frontend-cart-checkout-orders.md`（8 个任务）
**SDD 台账**：`.superpowers/sdd/2026-11-16-milestone-3-frontend-cart-checkout-orders/progress.md`
**前置**：M1–M3 后端与 M2 前端 storefront 均已合并 `master`（见 `docs/handoff/2026-11-15-m2-frontend-progress.md`）。

---

## 1. 一句话摘要

M3 前端 8 个任务全部完成：受保护路由与真实购物车角标、购物车页、地址 CRUD + 个人中心、确认订单（选/加地址 + 下单）、订单列表（状态 tab/分页）、订单详情（快照/时间线/截止提示）、订单操作（取消、确认收货、去支付 M4 占位）、README + 全量回归。独立评审 3 轮（T1–T2、T3–T4、T5–T7），发现均已修复或记录。全仓 `test / lint / build / web tsc` 四绿。

---

## 2. 仓库状态快照

```
分支:   feature/m3-frontend-cart-checkout-orders
相对 master: 0 behind / 10 ahead
工作区: ?? prototype/   ← 用户原型，明确不纳入版本控制（后续不再改动）
```

| 提交 | 说明 | 归属 |
|---|---|---|
| `bc7cb03` | feat(web): protected routes and real cart badge | Task 1 |
| `a0dd3d4` | feat(web): cart page with quantity and removal | Task 2 |
| `556de5c` | feat(web): account page with address crud | Task 3 |
| `21b31a9` | feat(web): checkout page with address selection and order submit | Task 4 |
| `012517f` | feat(web): orders list page with status tabs | Task 5 |
| `a921195` | feat(web): order detail page with timeline | Task 6 |
| `5f6b325` | feat(web): order cancel and confirm receipt actions | Task 7 |
| `0c5dcf4` | fix(web): clear query cache on auth change and cover cart edge cases | T1–T2 R1 |
| `bf76786` | fix(web): address dialog a11y and checkout/address edge cases | T3–T4 R1 |
| `967da31` | docs: m3 frontend demo flow and regression | Task 8 |
| `3314489` | fix(web): order pagination, stale action refresh and format fallbacks | T5–T7 R1 |
| `e3dad5e` | docs: m3 frontend completion handoff | 文档 |

---

## 3. 测试基线（本会话实测）

```powershell
pnpm --filter @gm/shared build            # exit 0
pnpm --filter @gm/web exec tsc --noEmit   # exit 0
pnpm test                                 # exit 0：shared 2 files/7 tests，api 18 files/82 tests，web 17 files/60 tests（共 149 例）
pnpm lint                                 # exit 0：3/3 packages
pnpm build                                # exit 0：shared + api + web，apps/web/dist 产物生成
```

Web 测试文件（17）：`client`、`i18n-parity`、`i18n-storage`、`button`、`quantity-stepper`、`sku-selector`、`header`、`auth-pages`、`protected-route`、`home`、`plp-page`、`pdp-page`、`cart-page`、`account-page`、`checkout-page`、`orders-page`、`order-detail`。

---

## 4. 已完成工作明细

### Task 1 — 受保护路由 + 购物车查询 hook + Header 真实角标 ✅
- `features/auth/ProtectedRoute.tsx`：`loading` 居中 Spinner、`guest` → `/login?redirect=<pathname+search>`、`authed` 渲染 children。
- `api/query-keys.ts`：cart/addresses/orders/order 收口；`api/cart.ts`：`useCart`（`enabled: authed`）、`useCartItemCount`、`useUpdateCartItem`（PATCH 返回整车 → setQueryData）、`useRemoveCartItem`（DELETE 204 → invalidate）。
- Header：角标 = 件数之和（0 隐藏、>99 显示 99+）；用户下拉增加「我的订单」「个人中心」。PDP 加购成功后失效购物车缓存。

### Task 2 — 购物车页 ✅
- `CartPage`/`CartItemRow`/`CartSummary`：条目（图/名/规格/单价/小计）、数量步进（max=min(99,stock)）、删除、合计（商品金额/免运费/应付）、去结算、空态/加载/错误重试；错误信封 → 共享词典 toast。
- `/cart` 受保护；删除 `CartStubPage` 与 `stubs` i18n 段；`cart` i18n 段（含复数键）。

### Task 3 — 地址 CRUD + 个人中心 ✅
- `api/addresses.ts`：`useAddresses` + create/update/delete（成功后 invalidate）。
- `components/address/AddressForm.tsx`：RHF + 共享 `createAddressSchema`、编辑回填、isDefault、错误本地化、dialog（聚焦首输入 + Escape 关闭）。
- `AccountPage`/`AddressList`：用户信息、菜单（订单/地址/收藏占位/账号安全）、地址列表（默认标记、编辑、删除确认、pending 防重）、账号安全区（email + 退出登录）；`/account` 受保护。

### Task 4 — 确认订单页 ✅
- `api/orders.ts#useCreateOrder`：`POST /orders` → setQueryData 详情 + invalidate cart/orders。
- `CheckoutPage`/`CheckoutAddress`/`CheckoutGoods`/`CheckoutSummary`：步骤条、地址选择（优先默认地址、支持内嵌新增并自动选中）、商品清单、金额汇总（无优惠行）、提交（`{addressId, items:[{skuId,quantity}]}`）→ toast + `navigate(/orders/:id, replace)`；空购物车/无地址/错误态；**不渲染买家备注**（后端无字段）。

### Task 5 — 订单列表 ✅
- `useOrders`、`lib/format.ts#formatDateTime`、`OrderStatusBadge`、`OrdersPage`：状态 tab（全部 + 5 活跃状态，写 `?status=` 并重置 page）、订单卡（单号/时间/状态/条目/件数/合计/查看详情）、分页、空态/错误态；`Pagination` 上移 `components/ui`（PLP 复用）。

### Task 6 — 订单详情（渲染）✅
- `useOrder`、`address-snapshot.ts#parseAddressSnapshot`（未知 JSON 安全降级）、`OrderTimeline`、`OrderDetailPage`：单号/状态徽标/状态副文案/支付截止提示、地址快照、条目快照、金额明细、时间线；`/orders/:id` 受保护。

### Task 7 — 订单操作 ✅
- `useCancelOrder`/`useConfirmReceipt`（共用 `useOrderAction`：setQueryData 详情 + invalidate 列表）。
- 详情页操作区：`PENDING_PAYMENT` → 去支付（M4 占位 toast）+ 取消订单（确认后 POST cancel，成功后状态/时间线即时更新）；`SHIPPED` → 确认收货（确认后 POST confirm-receipt）；409/错误信封 → danger toast。

### Task 8 — README + 全量回归 ✅
- README：进度更新 M3 前端完成、页面路由/演示闭环/里程碑边界说明。
- 全量回归四绿（见 §3）。

---

## 5. Review / fix 记录

| 范围 | 轮次 | 发现 | 处理 |
|---|---|---|---|
| T1–T2 | R1 | **Important**：购物车缓存非用户维度 + `signOut` 不清 Query 缓存 → 跨用户数据/角标泄漏（TanStack v5 disabled observer 仍返回 cache） | `AuthProvider` 接入 `useQueryClient`，登录/登出 `queryClient.clear()`（`0c5dcf4`）；补 auth 相关测试的 QueryClientProvider |
| T1–T2 | R1 | **Important**：header 未锁定「游客不请求 /cart / 登出角标消失 / >99 / 0 隐藏」；cart 缺 PATCH 失败、加载失败、库存钳制测试 | 全部补测（`0c5dcf4`） |
| T1–T2 | R1 Minor | CartPage 本地重算件数、dead i18n keys、en 单复数 | 复用 `useCartItemCount`、删 dead keys、`itemCount_one/_other` |
| T3–T4 | R1 | **PASS**，仅 Minor | dialog 聚焦/Escape；结算页已选地址失效回退；删除 pending 防重；补默认地址优先级/切换地址 POST body/库存不足 toast/表单校验/取消确认测试；补 `account.profile`、`checkout.addressRequired`（`bf76786`） |
| T5–T7 | R1 | **PASS**，无 Important；Minor：分页在空结果分支内、409 后不刷新详情、`formatDateTime` 对非法 ISO 抛错、dead i18n/无用代码、状态 tab 等 | 已修（`3314489`）：分页移出空态分支、动作失败 invalidate 详情、日期格式化回退、清理 dead keys/代码；补取消 409/取消弹窗取消/PAID 无操作/畸形快照/非法 status 测试 |

---

## 6. 已记录裁定与约束（仍生效）

- **里程碑边界**：支付页/支付动作归 M4（订单详情「去支付」为占位 toast）；管理后台归 M5/M6；收藏/评价/优惠（M7）不渲染或占位 toast；结算页不渲染买家备注/优惠行（后端无字段）。
- **购物车整单结算**（不做条目勾选/全选，后端无该语义）；运费恒 0「免运费」（后端未建模）。
- **缓存按用户隔离**：登录/登出清空 TanStack Query 缓存（`queryClient.clear()`），防跨用户泄漏；queryKey 统一 `api/query-keys.ts`。
- **受保护路由**：交易页（cart/checkout/orders/orders:id/account）统一 `ProtectedRoute`；游客回登录并带 `redirect`（登录页 `safeRedirect` 只接受站内路径）。
- **订单详情金额行**：商品金额/免运费/实付（不做优惠行）；订单条目一律用下单快照字段（`*Snapshot`），不重新拉商品数据。
- **地址表单**：始终用共享 `createAddressSchema` 做 resolver（编辑提交完整字段，PATCH 接受 partial，行为等价；避免 update schema `.partial()` 与 RHF resolver 类型适配成本）。
- **订单状态 tab**：仅 全部 + `PENDING_PAYMENT/PAID/SHIPPED/COMPLETED/CANCELLED`；`REFUNDING/REFUNDED`（二期）保留翻译键不展示 tab。
- **`Pagination` 通用化**：从 `features/plp` 上移到 `components/ui`（PLP/订单列表共用）。
- **`prototype/` 不跟踪**：用户明确后续不再改动，保持未跟踪。
- 环境：Windows 沙箱写权限问题沿用 M2 结论（本会话 `danger-full-access` 下构建/测试/提交正常，仓库内容未受影响）。

---

## 7. 已知遗留 Minor（不阻塞）

- 购物车数量加减非乐观更新（快速连点可能丢一次，计划如此实现）；可后续做 debounce/乐观更新。
- Access token 过期且 refresh 失败时，受保护页面显示错误态而非自动降级游客/跳登录（AuthProvider 既有边界，M4 支付会话处理时统一）。
- AddressForm 无焦点 trap/遮罩点击关闭（已做聚焦 + Escape）；完整 dialog 契约可后续补。
- 订单列表仅「查看详情」入口，列表内不直接取消/收货（操作集中在详情页）。
- 订单详情无实时倒计时（仅展示支付截止时间；后端超时扫描自动取消）。
- 订单分页窗口固定 5 个页码（沿用 PLP 组件）。
- `REFUNDING/REFUNDED` 的副文案/时间线映射暂沿用 PENDING/CANCELLED 文案（M3 状态机无出边，M7 退款时校正）。
- 订单/地址/购物车列表均无骨架屏（用 Spinner）。

---

## 8. 开发环境命令

```powershell
docker compose up -d                       # 本地 Postgres（测试/演示）
pnpm --filter @gm/shared build             # web 测试前必须先 build shared
pnpm --filter @gm/web dev                  # http://localhost:5173
pnpm --filter @gm/web exec vitest run      # web 测试（55 例）
pnpm --filter @gm/web exec tsc --noEmit    # web 类型检查
pnpm test                                  # turbo：shared + api + web（api 需 Postgres）
pnpm lint
pnpm build
```

- API base：`http://localhost:3000/api`（`VITE_API_URL` 可覆盖）。
- 认证：refresh token httpOnly cookie `gm_rt`，access token 只存内存，401 静默 refresh 重试一次。
- 演示账号（seed）：`demo@goodthings.market / <见 .env 的 SEED_DEMO_PASSWORD>`、`admin@goodthings.market / <见 .env 的 SEED_ADMIN_PASSWORD>`。
- 演示闭环：登录 → 详情加购 → 购物车 → 结算（选/加地址）→ 下单 → 订单列表/详情（取消/确认收货）→ 个人中心地址管理。

---

## 9. 后续路线图

1. **分支收尾**：本分支 10 提交四绿，待用户决定合并 `master` / 开 PR / 保留。
2. **M4 支付全栈**：支付页（支付宝沙箱 + Stripe 测试）、回调验签与幂等、订单详情「去支付」接线（替换占位 toast）、`PENDING_PAYMENT → PAID` 状态联动。
3. **M5 管理后台全栈**：订单管理/发货 API（`PAID → SHIPPED`）+ admin 前端（商品/订单发货/看板壳）+ 统一 `trackEvent()` 打点（M6 前置）。
4. **M6**：AI 导购 + 搜索完善 + 数据分析看板；**M7**：二期（优惠券/评价/退款/收藏）。
