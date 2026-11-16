# 工程质量基线（2026-11-17）

## 1. 覆盖率（`pnpm test:coverage`，v8，阈值强制）

| 包 | Lines | Statements | Functions | Branches | 阈值（lines/func/stmt/branches） |
| --- | --- | --- | --- | --- | --- |
| packages/shared | 100% | 100% | 100% | 100% | 80 / 80 / 80 / 70 |
| apps/api（排除 src/generated） | 92.42% | 92.42% | 96.58% | 85.2% | 80 / 80 / 80 / 70 |
| apps/web | 87.98% | 86% | 83.5% | 76.12% | 80 / 80 / 80 / 70 |

结论：三包 **Lines/Statements 均 > 80%**；API 与 shared 的 Functions > 80%；web Functions 83.5%。Branches 最低为 web 76.12%，仍高于阈值 70。

测试规模：309 例（shared 90 / api 122 / web 97）。未覆盖/低覆盖热点（后续可继续补）：
- `apps/api/src/payments/adapters/*`（Stripe 57% / Alipay 86%：真实 SDK 分支难以单测，e2e 用签名仿真覆盖关键路径）。
- `apps/web` 的 `PlpPage`/`FilterSidebar`（UI 交互分支多，65%/31%）：可补筛选/分页交互用例。
- `admin-analytics` 图表 SVG 在 jsdom 中不渲染（仅断言数据与容器）。

## 2. 变异测试（`pnpm mutation`，StrykerJS 10 + vitest runner）

| 目标 | Mutation score | Killed | Survived | No coverage | 结论 |
| --- | --- | --- | --- | --- | --- |
| packages/shared（order/product/category/analytics/assistant 契约） | **87.57%** | 162 | 23 | 0 | 通过（≥ high 85） |
| apps/api/src/orders/order-state-machine.ts | **78.13%** | 25 | 7 | 0 | 通过（≥ break 60，接近 high 85） |

改进记录：初测 shared 仅 36.22%（schema 只测「接受/拒绝」）→ 补边界值、状态迁移表精确断言、refine 消息/path、trim/正则细节后达到 87.57%。
剩余存活变异主要为 Zod 声明式 schema 的等价/消息类变异（StringLiteral/ObjectLiteral），对行为无实质影响；后续若要求 100% 可继续补错误消息级断言。

## 3. 模拟测试（`pnpm e2e:sim`）

`apps/api/test/journey.e2e-spec.ts`：真实测试库 + fake 支付 adapter，覆盖完整买家/管理员生命周期：
注册 → 浏览列表/详情 → 加购 → 下单（库存 10→9、购物车清空）→ 创建支付 → 模拟渠道异步回调（PAID + history SYSTEM）→ 管理员发货（SHIPPED + 物流单号）→ 确认收货（COMPLETED + 状态历史顺序）→ 看板核对（GMV/订单数/转化率/漏斗单调）。

外部依赖仿真策略：
- 支付：`PaymentProviderAdapter` fake（无真实签名/网络），回调走真实 notify 路由与结算服务。
- LLM：测试 override `LLM_CLIENT` fake（工具调用/降级/限流分支）。
- 数据库：真实 Postgres（migrate deploy + resetDb），非 mock。
- 前端：RTL + fetch mock；不触真实网络。

## 4. 工程化交付

- CI：`.github/workflows/ci.yml`（quality job：install→shared build→lint→web tsc→test:coverage→build→coverage artifact；mutation job：master 上跑两个 Stryker 目标）。
- Docker：`apps/api/Dockerfile`、`apps/web/Dockerfile` + `deploy/nginx.conf`（SPA fallback）、`.dockerignore`。
- Scripts：`test:coverage`、`mutation`、`e2e:sim`；turbo `test:coverage` task。
- 已知缺口：Playwright 浏览器 E2E、图片上传/对象存储、监控/日志/告警、生产 compose/Helm、事件表 TTL（均记录在交接文档）。