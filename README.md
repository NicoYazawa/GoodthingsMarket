# GoodthingsMarket

自营单店铺电商（TypeScript 全栈）。当前进度：里程碑 6 —— AI 导购、搜索完善与数据分析看板已接入；M1–M5 已合并 master。
设计文档：`docs/superpowers/specs/2026-11-12-goodthings-market-design.md`。

## 架构

- `packages/shared`：Zod schema、错误码、i18n 词条（zh-CN / en-US）
- `apps/api`：NestJS 12（ESM）+ Prisma 7 + PostgreSQL 16；认证基于 `@nestjs/authentication`（access JWT + refresh 轮换），外层 `AuthFacade` 防腐
- refresh token 存 Postgres（`RefreshToken`/`RevokedTokenFamily`），过官方 store 契约测试；access token 放响应体，refresh token 放 httpOnly cookie `gm_rt`

## 启动

    docker compose up -d
    Copy-Item .env.example .env
    pnpm install
    pnpm --filter @gm/shared build
    pnpm --filter @gm/api exec prisma generate
    pnpm --filter @gm/api exec prisma migrate dev
    pnpm --filter @gm/api seed
    pnpm --filter @gm/api exec vitest run     # 需 docker postgres 在跑（测试库自动创建）

> 全新检出必须先 `prisma generate`（生成客户端在 `src/generated/prisma/`，按设计不入库）。

演示账号（仅开发用，上线必须改）：
- admin@goodthings.market / Admin!2345678 （ADMIN）
- demo@goodthings.market / Demo!2345678 （CUSTOMER）

## 前端（apps/web）

    pnpm --filter @gm/shared build
    pnpm --filter @gm/web dev     # http://localhost:5173（API 已放行该源）
    pnpm --filter @gm/web exec vitest run
    pnpm --filter @gm/web exec tsc --noEmit

- 技术栈：Vite 8 + React 19 + TypeScript strict + Tailwind 4 + React Router 8 + TanStack Query 5 + react-i18next + react-hook-form/Zod（复用 `@gm/shared` schema）。
- 页面：`/` 首页、`/products` 列表、`/products/:id` 详情、`/login`、`/register`、`/cart` 购物车、`/checkout` 确认订单、`/orders` 订单列表、`/orders/:id` 订单详情、`/account` 个人中心（地址管理）；`/cart` 起的交易页均需登录（游客跳登录并回跳）。
- 演示闭环：登录（seed 账号 `demo@goodthings.market` / `Demo!2345678`）→ 商品详情选规格加购 → 购物车（改数量/删除）→ 确认订单（选/新增地址，提交）→ 订单列表/详情（取消、确认收货）→ 个人中心（地址 CRUD）。
- 语言切换在顶栏（中/EN），偏好存 `localStorage.gm_lang`；错误提示文案复用 `@gm/shared` 的 `zhCN.errors`/`enUS.errors`。
- 认证：access token 只存内存，refresh token 走 httpOnly cookie `gm_rt`，启动时静默续期（401 自动 refresh 重试一次）；登录/登出会清空 TanStack Query 缓存，避免跨用户数据泄漏。
- 里程碑边界：支付页与支付动作归 M4（订单详情「去支付」为占位 toast）；管理后台归 M5/M6；AI 导购入口为占位（M6 开放）；收藏、评价、优惠为二期元素，首版隐藏/占位。结算页不渲染买家备注/优惠行（后端无对应字段）。

## 认证 HTTP 契约

| 方法 | 路径 | 说明 | 成功响应 |
| --- | --- | --- | --- |
| POST | /api/auth/sign-up | 注册并登录 | 201 `{ user, accessToken, expiresIn }` + cookie `gm_rt` |
| POST | /api/auth/sign-in | 登录 | 200 同上 |
| POST | /api/auth/refresh | 用 cookie 续期（轮换） | 200 `{ accessToken, expiresIn }` + 新 cookie |
| POST | /api/auth/sign-out | 登出（吊销该 refresh 家族） | 204 |
| GET | /api/auth/me | 当前用户（Bearer） | 200 `UserPublic` |

错误统一信封：`{ code, message, details? }`（code 见 `@gm/shared` 的 `ErrorCodes`）。

## 目录 API（里程碑 2）

| 方法 | 路径 | 说明 | 成功响应 |
| --- | --- | --- | --- |
| GET | /api/categories | 分类树（游客可读） | 200 `CategoryNode[]` |
| GET | /api/products | 商品列表：page/limit/search/categoryId/minPrice/maxPrice/sort | 200 `{ items, total, page, limit }` |
| GET | /api/products/:id | 商品详情（仅 ON_SALE） | 200 `ProductPublic` |
| POST | /api/admin/categories | 新建分类（ADMIN） | 201 |
| PATCH/DELETE | /api/admin/categories/:id | 改/删分类（删空分类） | 200/204 |
| POST/PATCH | /api/admin/products[/:id] | 新建/更新商品（嵌套图片与 SKU） | 201/200 |
| POST | /api/admin/products/:id/{on-sale,off-sale} | 上下架 | 200 |
| POST/PATCH/DELETE | /api/admin/products/:id/skus[/:skuId] | SKU 增改删 | 201/200/204 |
| GET | /api/admin/products | 全状态列表（status 过滤） | 200 `{ items(含 status), total, page, limit }` |

> 价格筛选语义：`minPrice/maxPrice` = 「存在 SKU 价格落在区间内」。搜索为字面匹配（LIKE 元字符已转义）。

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

订单状态机：`PENDING_PAYMENT → PAID → SHIPPED → COMPLETED`，`PENDING_PAYMENT → CANCELLED`（用户取消/30 分钟超时，回滚库存）；发货 7 天自动完成。非法迁移 → 409 `ORDER_ILLEGAL_TRANSITION`。以上接口均需登录（无游客购物车）。

## 支付 API（里程碑 4：支付宝沙箱 + Stripe 测试）

| 方法 | 路径 | 说明 | 成功响应 |
| --- | --- | --- | --- |
| POST | /api/orders/:id/payments | 创建支付（body `{ provider: 'ALIPAY'\|'STRIPE' }`，仅本人待付款订单） | 201 `{ paymentId, provider, payUrl }` |
| POST | /api/payments/stripe/webhook | Stripe 回调（raw body + `Stripe-Signature`；处理 `checkout.session.completed` / `async_payment_succeeded`，其它合法事件 200 忽略） | 200 `{ received: true }` |
| POST | /api/payments/alipay/notify | 支付宝异步通知（form-urlencoded + RSA2 验签） | 200 文本 `success` / `failure` |

- 金额/订单校验：回调金额必须与支付单一致（否则 400 `PAYMENT_AMOUNT_MISMATCH`）；用 `metadata.paymentId`（Stripe）/ `out_trade_no`（支付宝）查我方支付单，不信任回调载荷。
- 幂等：重复回调 / 重复 notify 只落账一次（`Payment.externalTradeNo` 唯一 + 条件更新）；`Payment.callbackRaw` 存档原文。
- 状态联动：支付成功驱动订单 `PENDING_PAYMENT → PAID`（`OrderStatusHistory` operator=`SYSTEM`）；订单已取消/已支付时只记录支付成功，不做非法迁移（退款属二期）。
- 错误码：`PAYMENT_NOT_FOUND` / `PAYMENT_CALLBACK_INVALID` / `PAYMENT_AMOUNT_MISMATCH` / `PAYMENT_NOT_CONFIGURED` / `PAYMENT_ORDER_NOT_PAYABLE`；渠道未配置时创建支付返回 503。

### 本地演示（需先填 `.env` 支付项）

1. **Stripe**：`stripe listen --forward-to localhost:3000/api/payments/stripe/webhook`，把输出的 `whsec_...` 填入 `STRIPE_WEBHOOK_SECRET`；前端支付页选「信用卡 / Stripe」，用测试卡 `4242 4242 4242 4242` 完成支付。（若账号默认开启 Managed Payments，创建 Session 时已显式关闭 `managed_payments`，避免强制要求商品 tax_code。）
2. **支付宝**：`ngrok http 3000`，把公网地址填入 `ALIPAY_NOTIFY_URL`（如 `https://xxx.ngrok-free.app/api/payments/alipay/notify`）；前端支付页选「支付宝」，用沙箱买家账号在支付宝网关完成支付。
3. 支付完成后浏览器回到 `/orders/:id?paid=1`，页面自动轮询订单状态并展示「支付成功」；订单详情/列表状态变为待发货。
4. 回调幂等：对同一 session/notify 重复回调不会重复记账（可用 Stripe CLI 重放事件验证）。

## 管理后台（里程碑 5）

- 入口：<http://localhost:5173/admin>（需 ADMIN 账号：seed 提供 `admin@goodthings.market` / `Admin!2345678`）。
- 页面：经营概览（真实计数）、商品管理（列表/筛选/上下架、新建/编辑含图片与 SKU 库存）、分类管理（树形增删改）、订单管理（状态筛选、详情、发货填物流单号）。
- 发货规则：仅 `PAID` 订单可发货（`trackingNo` 必填、`carrier` 可选）；发货后订单变 `SHIPPED`，买家端订单详情展示物流信息；`SHIPPED` 满 7 天由后台扫描器自动 `COMPLETED`。
- 数据看板（recharts）与 AI 导购归里程碑 6，当前为入口占位。

商品管理复用既有 `/api/admin/products*` 接口，另有 `GET /api/admin/products/:id`（编辑器回填，可读任意状态）。

管理端订单 API（均需 ADMIN）：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /api/admin/orders | 全量订单列表（`status`/`orderNo`/`page`/`limit`，含买家 name/email） |
| GET | /api/admin/orders/:id | 订单详情（订单 + 买家公开信息） |
| POST | /api/admin/orders/:id/ship | 发货（body `{ trackingNo, carrier? }`，`PAID → SHIPPED`；非法状态 409 `ORDER_ILLEGAL_TRANSITION`） |

## AI 导购与数据分析（里程碑 6）

- AI 导购：<http://localhost:5173/assistant>（登录后可用；商品列表搜索框旁也有入口）。自然语言需求 → LLM function calling 调用 `searchProducts`（仅商品只读工具）→ 结构化推荐卡片。
- LLM 配置（OpenAI 兼容）：`.env` 填 `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`（默认 `deepseek-chat`）。**未配置或超时/失败时自动降级**为关键词搜索，并在页面明示「AI 暂不可用」。
- 成本与安全：每用户每分钟 10 次（429 `ASSISTANT_RATE_LIMITED`）；消息 ≤500 字；工具白名单；输出强制 JSON。
- 数据分析看板：<http://localhost:5173/admin/analytics>（ADMIN）——KPI、销售趋势、分类/渠道、搜索 vs AI、商品（热销/浏览/低库存）、转化漏斗、用户分析；`days=7|30`。低库存阈值 `LOW_STOCK_THRESHOLD`（默认 10）。
- 埋点：前端统一 `trackEvent()`；登录用户 `POST /api/events/track`，游客 `POST /api/events/track-public`；事件 `SEARCH / AI_QUERY / PRODUCT_CLICK / PRODUCT_VIEW / ADD_TO_CART`，`source` 为 `STANDARD / AI_ASSISTANT / DIRECT`。金额/订单指标直接从 Order/Payment 聚合（事件表只记行为）。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | /api/events/track | 登录用户行为埋点（服务端记录 userId） |
| POST | /api/events/track-public | 游客行为埋点（userId 为空） |
| POST | /api/assistant/chat | AI 导购（body `{ message, locale? }`，登录可用） |
| GET | /api/admin/analytics?days=7\|30 | 看板六区块聚合（ADMIN） |

## 工程质量与 CI（工程化基线）

- **CI**：`.github/workflows/ci.yml` —— push/PR 触发 lint、Web 类型检查、`pnpm test:coverage`（三包覆盖率阈值强制）、`pnpm build`；master 额外跑 Stryker 变异测试。Postgres 16 以 service 提供测试库。
- **覆盖率**（`pnpm test:coverage`，阈值见各包 vitest 配置）：

  | 包 | Lines | Functions | Branches | 说明 |
  | --- | --- | --- | --- | --- |
  | packages/shared | 99.66% | 83.33% | 100% | Zod 契约 + 错误码 |
  | apps/api | 92.42% | 96.58% | 85.2% | 排除 `src/generated`（Prisma 生成代码） |
  | apps/web | 87.98% | 83.5% | 76.12% | React 页面/组件/API hooks |

- **变异测试**（`pnpm mutation`，StrykerJS + vitest runner）：
  - `packages/shared`（order/product/category/analytics/assistant 契约）：**87.57%**（162 killed / 23 survived / 0 no-coverage）。
  - `apps/api/src/orders/order-state-machine.ts`：**78.13%**（25 killed / 7 survived）。
- **模拟测试**（`pnpm e2e:sim`）：`apps/api/test/journey.e2e-spec.ts` 端到端业务仿真——注册→浏览→加购→下单（扣库存）→创建支付→模拟渠道回调→管理员发货→确认收货→看板核对；外部渠道以 fake adapter 仿真，无真实网络。
- **Docker**：`apps/api/Dockerfile`（Node 22 多阶段构建 API）、`apps/web/Dockerfile`（构建后 nginx 托管 SPA，`deploy/nginx.conf` 提供 history fallback）；`.dockerignore` 排除依赖/产物。

```powershell
pnpm test:coverage      # 三包覆盖率（阈值不达标即失败）
pnpm mutation           # 共享契约 + 订单状态机变异测试
pnpm e2e:sim            # 端到端业务仿真（真实测试库 + fake 支付渠道）
docker build -f apps/api/Dockerfile -t gm-api .
docker build -f apps/web/Dockerfile -t gm-web --build-arg VITE_API_URL=http://localhost:3000/api .
```

- **尚未覆盖的工程化项**：浏览器级 Playwright E2E（当前为 API 仿真 + RTL 组件测试）、图片上传/对象存储、监控告警与日志采集、生产 compose/Helm。

## 测试

- `pnpm test`（turbo 跑 shared + api + web 全部用例）
- API 测试用 `TEST_DATABASE_URL` 指向的 `goodthings_test` 库，vitest globalSetup 自动建库并 `prisma migrate deploy`；用例间 TRUNCATE。
- Web 测试用 Vitest + RTL（jsdom），mock `globalThis.fetch`，不连真库；`pnpm --filter @gm/web exec tsc --noEmit` 做 strict 类型检查。
