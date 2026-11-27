# 好物集市 GoodthingsMarket

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript) ![NestJS](https://img.shields.io/badge/NestJS-12-e0234e?logo=nestjs) ![React](https://img.shields.io/badge/React-19-61dafb?logo=react) ![Prisma](https://img.shields.io/badge/Prisma-7-5a67d8?logo=prisma)

**English:** [README.en.md](./README.en.md)

一个可直接运行的 TypeScript 全栈单店铺电商示例，覆盖浏览、搜索、购物车、下单、支付、订单履约、管理后台与 AI 导购。前后端共享 Zod 契约、错误码与中英文文案，数据库使用 PostgreSQL，支付支持 Stripe 与支付宝支付。

## 功能截图

### 买家端

| 首页 | 商品详情 |
| --- | --- |
| ![中文首页](./docs/screenshots/zh/01-home.jpg) | ![中文商品详情](./docs/screenshots/zh/02-product.jpg) |

| 确认订单 | 收银台 |
| --- | --- |
| ![中文确认订单](./docs/screenshots/zh/03-checkout.jpg) | ![中文收银台](./docs/screenshots/zh/04-payment.jpg) |

### AI 导购与管理后台

| AI 导购 | 数据看板 |
| --- | --- |
| ![中文 AI 导购](./docs/screenshots/zh/05-assistant.jpg) | ![中文数据看板](./docs/screenshots/zh/06-admin-analytics.jpg) |

## 功能特性

- **买家端**：首页、分类/搜索、商品详情、规格选择、购物车、地址管理、下单、订单状态时间线、取消/确认收货。
- **支付**：Stripe Checkout 与支付宝支付，签名校验、金额校验、回调幂等。
- **管理端**：商品/分类/订单管理、上下架、发货、经营看板（GMV、趋势、渠道、搜索、漏斗、用户）。
- **AI 导购**：LLM function calling 只读商品检索，输出结构化推荐卡片；未配置或失败时自动降级为关键词搜索。
- **质量保障**：共享 Zod 契约、错误信封、单元测试、API e2e、覆盖率阈值、Stryker 变异测试、编码守卫。
- **双语**：中文/英文界面、错误文案与 API 契约同步。

## 快速开始

环境要求：Node ≥ 22.12、pnpm 9.15、Docker（PostgreSQL 16，本地端口 `5433`）。

```bash
docker compose up -d
cp .env.example .env          # Windows: Copy-Item .env.example .env
pnpm install
pnpm --filter @gm/shared build
pnpm --filter @gm/api exec prisma generate
pnpm --filter @gm/api exec prisma migrate dev
pnpm --filter @gm/api seed
```

启动服务：

```bash
# 后端 http://localhost:3000
pnpm --filter @gm/api build && node apps/api/dist/src/main.js

# 前端 http://localhost:5173
pnpm --filter @gm/web dev
```

> 首次检出必须先 `prisma generate`：生成的 Prisma 客户端在 `apps/api/src/generated/prisma/`，按设计不入库。
> `JWT_SECRET` 必须替换为至少 32 字符的随机值；占位值或空值会在启动时被拒绝。
> 演示账号口令从 `.env` 的 `SEED_ADMIN_PASSWORD` / `SEED_DEMO_PASSWORD` 读取；留空时开发态生成一次性随机口令，生产环境必须显式配置。
> 浏览器语言偏好保存在 `localStorage.gm_lang`，也可通过顶栏中/英切换。

## 环境变量

| 变量                                                           | 用途                       |
| ------------------------------------------------------------ | ------------------------ |
| `DATABASE_URL` / `TEST_DATABASE_URL`                         | 开发库与测试库连接串；本地默认端口 `5433` |
| `JWT_SECRET` / `JWT_ISSUER` / `JWT_AUDIENCE`                 | access token 签名与校验       |
| `CORS_ORIGINS`                                               | 允许的前端源白名单，生产必填，不能为 `*`   |
| `COOKIE_SECURE`                                              | 非生产环境可显式开启；生产强制开启        |
| `APP_PUBLIC_URL` / `API_PUBLIC_URL`                          | 支付回跳与回调默认地址              |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET`                | Stripe 支付渠道              |
| `ALIPAY_APP_ID` / `ALIPAY_PRIVATE_KEY` / `ALIPAY_PUBLIC_KEY` | 支付宝密钥模式                  |
| `ALIPAY_GATEWAY` / `ALIPAY_NOTIFY_URL`                       | 支付宝网关与公网异步通知地址          |
| `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`                 | OpenAI 兼容 LLM，未配置时自动降级   |
| `LOW_STOCK_THRESHOLD`                                        | 看板低库存阈值                  |
| `SEED_ADMIN_*` / `SEED_DEMO_*`                               | 演示账号 seed 凭据             |

完整说明见 [.env.example](./.env.example)。

## 项目结构

```text
apps/api/           NestJS 12 + Prisma 7 + PostgreSQL
apps/web/           Vite 8 + React 19 + Tailwind 4 + TanStack Query
packages/shared/    Zod schema / DTO / 错误码 / 中英文文案
apps/api/test/      API 单元测试与 e2e
apps/web/test/      React 组件与集成测试
docs/screenshots/   中英文 README 功能截图
deploy/             nginx 配置
```

## 主要 API

| 分组    | 端点                                                                                      |
| ----- | --------------------------------------------------------------------------------------- |
| 认证    | `/api/auth/sign-up`、`sign-in`、`refresh`、`sign-out`、`me`                                 |
| 商品    | `/api/categories`、`/api/products[/:id]`                                                 |
| 购物车   | `/api/cart`、`/api/cart/items[/:id]`                                                     |
| 地址    | `/api/addresses[/:id]`                                                                  |
| 订单    | `/api/orders[/:id]`、`cancel`、`confirm-receipt`                                          |
| 支付    | `/api/orders/:id/payments`、`/api/payments/stripe/webhook`、`/api/payments/alipay/notify` |
| AI 导购 | `/api/assistant/chat`                                                                   |
| 管理端   | `/api/admin/*`、`/api/admin/analytics`                                                   |
| 埋点    | `/api/events/track`、`/api/events/track-public`                                          |

错误响应统一为 `{ code, message, details? }`，code 定义在 `packages/shared/src/errors.ts`。

## 部署提示

- 前后端 Dockerfiles：`apps/api/Dockerfile`、`apps/web/Dockerfile`。
- 生产需配置 HTTPS/HSTS、同域 `/api` 反代、真实支付凭据、CORS 白名单与安全的 seed 凭据。

## 许可

[MIT](./LICENSE) © 2026 GoodthingsMarket contributors
