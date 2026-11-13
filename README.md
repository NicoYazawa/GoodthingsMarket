# GoodthingsMarket

自营单店铺电商（TypeScript 全栈）。当前进度：里程碑 1 —— Monorepo + Prisma 数据层 + 认证后端。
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

## 测试

- `pnpm test`（turbo 跑 shared + api 全部用例）
- API 测试用 `TEST_DATABASE_URL` 指向的 `goodthings_test` 库，vitest globalSetup 自动建库并 `prisma migrate deploy`；用例间 TRUNCATE。
