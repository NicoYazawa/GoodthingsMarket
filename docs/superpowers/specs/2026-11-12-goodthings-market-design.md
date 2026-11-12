# GoodthingsMarket 设计文档（Design Spec）

- 日期：2026-11-12
- 状态：待评审
- 形态：自营单店铺电商网站（买家端 + 管理后台）
- 目标：作品集项目——功能完整、工程规范（类型安全/测试/分层），支付走真实 SDK 的沙箱/测试模式

## 1. 范围

### In Scope（本次交付）

1. 用户体系：注册/登录（邮箱+密码）、个人中心、收货地址管理
2. 商品体系：分类、商品列表/详情、SKU 规格、库存、商品图、搜索/筛选/排序
3. 购物车：**仅登录用户**可加购（无游客购物车）
4. 订单：下单、订单状态机、订单列表/详情、取消
5. 支付：支付宝沙箱 + Stripe 测试账号双渠道，回调验签 + 幂等
6. AI 导购：自然语言需求 → LLM function calling → 推荐商品卡片（含跳转链接）
7. 数据分析看板：销售趋势、搜索/AI 对比、商品分析、转化漏斗、用户分析
8. 管理后台（/admin，角色守卫）：商品/分类/SKU 库存、订单发货、看板
9. 国际化：中文（zh-CN）/ 英文（en-US）双语

### Out of Scope（明确不做，防蔓延）

- 多商家/店铺/分账体系
- 游客购物车（游客可浏览/搜索，加购/收藏/下单/AI 导购必须登录）
- Redis、消息队列、向量数据库（商品检索用 pg_trgm/关键词，千级商品足够）
- AI 多轮对话（第一版单轮「需求 → 推荐」）
- TOTP/魔法链接/OIDC 等进阶认证能力
- 真实支付（生产环境）、发票、多仓库存
- 秒杀/抢购（三期再议）
- 推荐系统/猜你喜欢（**确定不做**：AI 导购已覆盖商品发现场景，商品详情页的关联商品用分类规则即可，不引入推荐算法）

## 2. 技术栈与版本基线（2026-11 核实）

| 层 | 技术 | 版本 | 说明 |
|---|---|---|---|
| 运行时 | Node.js | 22 LTS（≥22.12） | NestJS 12 要求 20.19+ 或 22.12+ |
| 后端 | NestJS | 12.4.x | ESM 包；Standard Schema 校验一等公民（Zod 可直接进路由参数） |
| ORM | Prisma | 7.x 稳定版 | **不用 8.x（尚为 RC）** |
| 前端 | React | 19.3.x | React Compiler 可用 |
| 构建 | Vite | 8.x | |
| 路由 | React Router | 8.x | |
| 数据请求 | TanStack Query | 5.x | |
| 表单 | react-hook-form + Zod | 当前稳定 | 共享校验 schema |
| 样式 | Tailwind CSS | 4.x + shadcn/ui | |
| 语言 | TypeScript | 5.9.x，strict | |
| 图表 | recharts | 当前稳定 | 折线/柱状/环形/漏斗 |
| 测试 | Vitest（全仓：API/Web/shared）+ RTL（Web） | 当前稳定 | API 测试同用 Vitest + supertest，避开 Jest 与 Nest 12 ESM 包的兼容坑 |
| 仓库 | pnpm workspaces + Turborepo | 当前稳定 | |
| 数据库 | PostgreSQL | 16+ | 本地 docker-compose |

## 3. 总体架构

```
GoodthingsMarket/
├── apps/
│   ├── web/          # React 19 + Vite（买家端 + /admin 管理后台，单应用）
│   └── api/          # NestJS 12 + Prisma + PostgreSQL
├── packages/
│   └── shared/       # Zod schema、DTO 类型、错误码、常量、locales（中英词条）
└── docker-compose.yml  # 本地 Postgres
```

- 端到端类型共享：Prisma 类型 → `packages/shared` Zod schema → 前后端共用；NestJS 12 路由参数直接消费 Standard Schema（Zod），零适配层。
- 后端模块划分：`auth`、`users`、`addresses`、`categories`、`products`、`cart`、`orders`、`payments`、`assistant`、`analytics`、`admin`。
- 不引入 Redis/队列：购物车落库；支付回调同步处理。

## 4. 数据模型

### 核心表

- **User**：id、email（unique）、passwordHash、name、role（CUSTOMER / ADMIN）、createdAt
- **Address**：id、userId、receiverName、phone、province、city、district、detail、isDefault
- **Category**：id、nameI18n（JSON：{zh, en}）、slug、parentId（可空，两级分类）、sort
- **Product**：id、categoryId、nameI18n、descriptionI18n（JSON：{zh, en}）、status（DRAFT / ON_SALE / OFF_SALE）、createdAt；名称建 pg_trgm 索引支持模糊搜索
- **ProductImage**：id、productId、url、sort
- **ProductSku**：id、productId、specName（如「黑色 / XL」）、price（Decimal）、stock、skuCode
- **Cart**：id、userId（unique，一人一车）
- **CartItem**：id、cartId、skuId、quantity
- **Order**：id、orderNo（unique）、userId、addressSnapshot（JSON）、totalAmount、status、cancelDeadline（超时取消截止时间）、createdAt、paidAt、shippedAt、completedAt
- **OrderItem**：id、orderId、skuId、productId、productNameSnapshot、skuSpecSnapshot、priceSnapshot、quantity、imageUrlSnapshot（下单快照，防商品改价影响历史订单）
- **OrderStatusHistory**：id、orderId、fromStatus、toStatus、operator（USER / ADMIN / SYSTEM）、note、createdAt
- **Payment**：id、orderId、provider（ALIPAY / STRIPE）、amount、status（PENDING / SUCCESS / FAILED / REFUNDED）、externalTradeNo、callbackRaw（JSON 存档）、createdAt、paidAt
- **AnalyticsEvent**：id、type、source、query、productId（可空）、userId（可空）、metadata（JSON）、createdAt

### 二期表（本期只留迁移路径，不建）

Coupon、Review、Refund、Favorite。

### AnalyticsEvent 枚举

- `type`：`SEARCH`（传统搜索）/ `AI_QUERY`（AI 导购）/ `PRODUCT_CLICK`（商品点击）/ `PRODUCT_VIEW`（详情浏览）/ `ADD_TO_CART`（加购）
- `source`：`STANDARD` / `AI_ASSISTANT` / `DIRECT`
- 金额/订单指标**不走事件表**，直接从 Order 表聚合（数据权威）；事件表只记用户行为。

## 5. 认证与授权

- 依赖 `@nestjs/authentication` 0.1.x（**锁定精确版本**，升级单独评估 changelog）。
- **薄用法**：仅邮箱+密码注册/登录、access/refresh token、全局守卫、`@Public()` 与当前用户装饰器。TOTP/魔法链接/OIDC 不用。
- **防腐层**：`apps/api/src/auth/` 定义 `AuthFacade` 接口（login / refresh / logout / currentUser），业务模块只依赖该接口与 `packages/shared` 的 `User` 类型，不直接 import 包内类型。若 0.1.x API 大改或踩坑，仅替换 `auth/` 目录内部实现（如换 Passport 标准栈），业务代码零改动。
- 密码哈希用包内置 `PasswordHasher`（node:crypto scrypt，OWASP 参数 N=2^17，自带 `needsRehash` 登录时升级），不自行调参、不引 bcrypt。
- Token 存放：refresh token → httpOnly cookie；access token → 前端内存（不落 localStorage）。
- `/admin` 路由前端角色守卫 + 后端 ADMIN 角色校验（守卫双保险）。
- seed 脚本初始化管理员账号与演示数据（分类、商品、SKU）。

## 6. 订单状态机与库存

```
PENDING_PAYMENT → PAID → SHIPPED → COMPLETED
       ↓
   CANCELLED（用户取消 / 超时未付，回滚库存）
（二期）REFUNDING → REFUNDED
```

- 状态迁移集中在 `OrderStateMachine`：白名单式迁移表，非法迁移抛 `ORDER_ILLEGAL_TRANSITION` 错误码；每次迁移写 `OrderStatusHistory`。
- 库存：**下单时**扣减（事务 + `UPDATE ... SET stock = stock - n WHERE stock >= n` 原子递减，不足则下单失败）；取消回滚库存。超时取消：下单时记 `cancelDeadline`，由定时任务（NestJS `@nestjs/schedule`，分钟级扫描）执行（不引入外部队列）。
- 支付成功回调驱动 `PENDING_PAYMENT → PAID`；管理员发货驱动 `PAID → SHIPPED`（填物流单号）；用户确认收货或发货后 7 天自动 `SHIPPED → COMPLETED`。

## 7. 支付（双渠道统一抽象）

```ts
// packages/shared 或 api 内
interface PaymentProvider {
  createPayment(order, method): Promise<{ payUrl?: string; qrCode?: string }>
  verifyCallback(payload: unknown): Promise<{ orderId: string; externalTradeNo: string; success: boolean }>
  queryPayment(order): Promise<PaymentStatus>
}
```

- `AlipaySandboxProvider`：支付宝沙箱 SDK（网页跳转/扫码）；回调端点 `/payments/alipay/notify`。
- `StripeTestProvider`：Stripe 测试模式 Checkout Session；webhook 端点 `/payments/stripe/webhook`。
- 下单后用户在支付页选渠道；两个回调端点都做**签名校验 + 幂等**（同一 `externalTradeNo` 重复回调不重复改状态、不重复记账；回调原文存 `Payment.callbackRaw`）。
- 回调处理成功后驱动订单状态机 `→ PAID` 并记录 `Payment.status = SUCCESS`。
- 演示说明写入 README：支付宝沙箱买家账号、Stripe 测试卡（4242 4242 4242 4242）。

## 8. AI 导购（AssistantModule）

- 入口：搜索框旁「AI 导购」模式 / 独立页面；**登录后可用**。
- LLM：OpenAI 兼容接口，env 配 `LLM_BASE_URL` / `LLM_API_KEY` / `LLM_MODEL`（默认 DeepSeek，可换任意兼容商）。
- 流程（function calling，单轮）：
  1. 用户输入自然语言需求（如「200 元以内适合通勤的蓝牙耳机」）
  2. LLM 提取意图（关键词、价格区间、分类偏好）→ 调用 `searchProducts` 工具（工具内部 Prisma 查询：pg_trgm 关键词 + 价格区间 + 分类筛选，只返回商品数据）
  3. LLM 生成结构化推荐 `[{productId, reason, link}]`，强制 JSON 输出；前端渲染商品卡片（图/价/推荐理由），点击直达商品详情
- 降级：LLM 超时/失败 → 回退为普通关键词搜索结果 + 提示「AI 暂不可用」。
- 成本控制：每用户每分钟限次（内存计数限流）。
- 安全：工具仅暴露商品查询能力（防 prompt 注入越权）；输出强制结构化；请求体长度限制。
- 事件：每次调用记 `AnalyticsEvent(type=AI_QUERY)`；推荐卡片被点击记 `PRODUCT_CLICK(source=AI_ASSISTANT)`。

## 9. 数据分析看板（/admin/analytics）

采集：前端统一 `trackEvent()` 工具打点（搜索框、AI 导购、商品列表/详情、加购按钮）。

六大区块（recharts，组件化：`<KpiCard>` `<TrendChart>` `<FunnelChart>` 等）：

1. **KPI 概览**：今日 GMV、今日订单数、支付转化率、注册用户总数、AI 导购调用次数（环比昨日箭头）
2. **销售趋势**：GMV/订单量双轴折线（7 天 / 30 天 / 按周）；销售额按分类环形图、按支付渠道（支付宝 vs Stripe）柱状图；客单价（AOV）趋势
3. **搜索与 AI 导购**：传统搜索 vs AI 导购对比（查询次数、商品点击数、点击转化率）；热门搜索词 Top 10；AI 推荐被点 Top 商品；无结果/低效 query 列表（需求缺口）
4. **商品分析**：热销 Top 10（销量/销售额切换）、浏览量 Top、低库存预警表（可售库存 < 阈值，默认 10，后台可配置）、零动销商品数
5. **转化漏斗**：商品页浏览 → 加购 → 提交订单 → 支付成功，四级漏斗（每级转化率/流失率），可按 source 过滤（对比 AI 导购来源 vs 传统搜索来源转化差异）
6. **用户分析**：注册增长趋势、新老客下单占比、复购率（下单 ≥2 次用户占比）、平均下单频次

性能：万级事件 Prisma `groupBy` 实时聚合足够；预留每日聚合表 `DailyStats` 迁移路径，量大再上。

## 10. 国际化（i18n）

- 前端 react-i18next，zh-CN / en-US，语言偏好存 localStorage。
- 文案键统一放 `packages/shared/locales/`，两端共享；后端只发 code（订单状态、支付状态等），前端翻译展示名。
- 商品/分类的业务数据双语字段（`nameI18n` / `descriptionI18n` JSON 列），不靠翻译库。

## 11. 前端页面结构（apps/web）

**买家端**：首页（Banner/分类/热销）→ 商品列表（筛选/排序/搜索 + AI 导购入口）→ 商品详情（SKU 选择器、库存联动、图片预览）→ 购物车 → 确认订单（选地址）→ 支付页（选支付宝/Stripe）→ 订单列表/详情 → 个人中心（地址管理、收藏入口预留）。

**管理后台（/admin）**：商品/分类/SKU 库存管理、订单管理（发货、填物流单号）、数据分析看板。

- 状态管理：TanStack Query 管服务端状态；轻量全局态（当前用户、语言）用 Context，不引 Redux/Zustand（YAGNI）。
- UI：Tailwind CSS + shadcn/ui。

## 12. 错误处理与降级

- API 统一错误信封 `{ code, message, details? }`，错误码常量在 `packages/shared`（如 `ORDER_ILLEGAL_TRANSITION`、`STOCK_INSUFFICIENT`、`PAYMENT_SIGNATURE_INVALID`、`AI_RATE_LIMITED`）。
- NestJS 全局异常过滤器 + 请求校验（Standard Schema）。
- 前端 TanStack Query 重试策略 + toast 提示；支付页与 AI 导购的降级路径见 §7/§8。

## 13. 工程质量

- TypeScript strict；ESLint + Prettier；pnpm + Turborepo 任务编排。
- 测试：
  - API（Jest）：订单状态机全迁移（含非法迁移）、支付回调幂等（重复回调不重复记账）、库存原子扣减/超卖防护、AuthFacade 契约必测
  - Web（Vitest + RTL）：SKU 选择器、购物车、漏斗组件等关键组件
  - E2E（Playwright）：后补
- Prisma migration 管理表结构；docker-compose 起 Postgres。
- README：架构图、启动步骤、沙箱支付演示说明、AI 导购配置说明。

## 14. 里程碑

1. 脚手架（monorepo + docker-compose + lint/test 骨架）+ Prisma schema + Auth（注册/登录/刷新）
2. 商品/分类/SKU + 买家端列表/详情（i18n 同步搭好）
3. 购物车（登录态）+ 订单状态机 + 库存
4. 双支付接入（支付宝沙箱 + Stripe 测试）+ 回调验签幂等
5. 管理后台 + 发货流程
6. 传统搜索完善 + AI 导购 + 数据分析看板
7. 二期（另立 spec）：优惠券、评价、退款售后、收藏夹、AI 多轮对话

## 15. 风险与对冲

| 风险 | 对冲 |
|---|---|
| `@nestjs/authentication` 0.1.x API 变动 | 锁版本 + AuthFacade 防腐层，必要时仅换 `auth/` 内实现 |
| Prisma 8 尚为 RC | 固定 7.x 稳定版，不追新 |
| 支付宝沙箱环境差异/不稳定 | Stripe 测试渠道保底可演示；README 写明两个渠道的演示步骤 |
| LLM 不可用/超时 | 降级为关键词搜索 + 明示提示 |
| 事件表膨胀 | 先实时聚合；预留 `DailyStats` 每日聚合迁移路径 |
