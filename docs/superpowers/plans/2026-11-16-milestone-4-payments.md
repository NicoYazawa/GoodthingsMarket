# Milestone 4 (Payments): 支付宝沙箱 + Stripe 测试双渠道支付实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 打通「下单 → 选渠道支付 → 回调验签 → 幂等落账 → 订单变为 PAID → 前端展示支付结果」的完整双渠道支付闭环（支付宝沙箱 + Stripe 测试模式）。

**Architecture:** 后端新增 `payments` 模块：`PaymentProviderAdapter` 防腐接口 + 两个渠道实现（Stripe 官方 SDK；支付宝用 `node:crypto` 实现与官方一致的 RSA2 签名/验签），统一 `PaymentSettlementService` 做验签后结算（金额校验、条件更新幂等、订单状态机 `PENDING_PAYMENT → PAID`）。回调端点：`POST /api/payments/stripe/webhook`（raw body + `Stripe-Signature`）与 `POST /api/payments/alipay/notify`（form-urlencoded + RSA2）。前端新增支付页 `/orders/:id/pay`（渠道选择 → 创建支付 → 跳转托管收银台/支付宝网关），支付返回后轮询订单状态并展示结果。

**Tech Stack:** NestJS 12（Express platform，`NestFactory.create(..., { rawBody: true })`）/ Prisma 7 / PostgreSQL 16 / `stripe` ^23（唯一新增依赖）/ `node:crypto` RSA2 / React 19 + React Router 8 + TanStack Query 5 / Vitest + RTL / Vitest + supertest（API e2e）。

**Spec:** `docs/superpowers/specs/2026-11-12-goodthings-market-design.md`（§7 支付、§12 错误处理、§13 工程质量、§14 里程碑 4）。前置：M1–M3 已合并 master；`Payment`/`PaymentStatus`/`PaymentProvider` 模型与枚举已存在（`apps/api/prisma/schema.prisma`），订单状态机已支持 `PENDING_PAYMENT → PAID`（`OrderStateMachine.transition`）。

## Global Constraints

- 版本基线：Node 22 LTS、TS 5.9 strict、NestJS 12 ESM、Prisma 7、Postgres 16。**新增依赖仅 `stripe`**（安装时以 registry 实况为准，主版本不得偏离 ^23）；不引入 `alipay-sdk`（Ruling，见下）。
- **不要改数据库 schema**：`Payment` 模型字段已满足需求（`orderId/provider/amount/status/externalTradeNo @unique/callbackRaw/paidAt`）。
- **金额单位**：库内 `Payment.amount`/`Order.totalAmount` 为元（Decimal 10,2）；Stripe 入参 `amount_total` 为分（×100 取整）；支付宝 `total_amount` 为元字符串（`toFixed(2)`）。所有回调金额都必须与 `Payment.amount` **精确相等**，否则 400 `PAYMENT_AMOUNT_MISMATCH`，不落账。
- **验签失败/载荷非法** → 400 `PAYMENT_CALLBACK_INVALID`；未知 payment → 400 `PAYMENT_NOT_FOUND`；订单非 `PENDING_PAYMENT` 或已过 `cancelDeadline` 时创建支付 → 400 `PAYMENT_ORDER_NOT_PAYABLE`；渠道 env 未配置 → 503 `PAYMENT_NOT_CONFIGURED`。
- **幂等**：Stripe 同一 `event`/`session` 重复回调、支付宝同一 `trade_no` 重复 notify，都只落账一次（`Payment.status === SUCCESS` 直接返回；落账用 `updateMany({ where: { id, status: 'PENDING' } })` 条件更新防并发）。`Payment.externalTradeNo` 数据库唯一。
- **不信任回调载荷**：只信任验签结果，用**我们自己的 paymentId**（Stripe `metadata.paymentId` / 支付宝 `out_trade_no`）查库，金额与订单都从库内取；回调里的订单号/金额只用于校验相等。
- 回调成功 → `Payment.status=SUCCESS` + `paidAt` + `externalTradeNo` + `callbackRaw`（原文存档），并驱动订单 `PENDING_PAYMENT → PAID`（operator=`SYSTEM`）。若订单已非待付款（如已被超时取消），只记录 Payment 成功、**不**做非法迁移（注释说明；真实环境应走退款，二期）。
- **Stripe webhook 需要 raw body**：`main.ts` 使用 `NestFactory.create(AppModule, { rawBody: true })`；测试里 `createNestApplication({ rawBody: true })`。支付宝 notify 用解析后的 form 字段验签，不需要 raw body。
- 本地演示（用户已确认）：Stripe CLI 转发 webhook + ngrok 暴露支付宝 `notify_url`；凭据稍后提供，缺失时端点返回 `PAYMENT_NOT_CONFIGURED`，不阻塞开发与自动化测试（测试用夹具密钥/自生成 RSA 密钥对）。
- 错误码与文案统一放 `@gm/shared`（`errors.ts` + `locales/*`），前端复用 `i18n/errors.ts#errorMessage`；zh/en 键集 parity 由现有测试守卫。
- 测试：API e2e 用 supertest + 真实测试库（沿用 `apps/api/test/db.ts` 的 `createTestPrisma/resetDb`）；不真实请求 Stripe/支付宝网络（webhook 用 SDK 生成测试签名；支付宝 notify 用测试私钥签名）。Web 用 Vitest + RTL mock fetch。
- 提交规范：`feat(api): ...` / `feat(web): ...` / `fix(...)` / `docs: ...`；每任务 TDD（先失败测试→实现→通过→commit）。
- 分支：`feature/m4-payments`（基于 master）；SDD：controller 实现 + 每任务只读独立评审 + 四绿回归后合并。

### Rulings（记录决策）

- **Ruling：不引入 `alipay-sdk`**，用 `node:crypto` 实现 RSA2：`page.pay` 请求签名与 notify 验签算法与支付宝官方一致（参数按 key 字典序、剔除 `sign`/`sign_type` 与空值、`RSA-SHA256`），沙箱可直接使用；收益：无 CJS/ESM 兼容风险、测试可用自生成密钥对完整验证、依赖更少。Cost if wrong：官方 SDK 的细节（如证书模式）需自行补充，本计划只用普通公钥模式。
- **Ruling：Stripe 用 Checkout Session 托管收银台**（测试卡 4242…），不做自建卡表单（PCI 范围外，spec 允许）。`STRIPE_CURRENCY` 默认 `cny`（可用 env 覆盖）。
- **Ruling：创建支付每次新建一条 `Payment`**（不复用旧 PENDING），前端每次点击只调用一次；幂等由回调侧保证（`externalTradeNo` 唯一 + 条件更新）。Cost if wrong：极端重复点击会留下多条 PENDING 记录（演示可接受）。
- **Ruling：支付页外部跳转用 `window.location.assign`**（Stripe Checkout / 支付宝网关都是外部 URL，前端无法 SPA 内拦截）。
- **Ruling：前端支付结果靠轮询订单详情**（`?paid=1` 时 `refetchInterval: 3000`，最多约 2 分钟），不新增 `GET /payments/:id`（YAGNI；订单状态即事实源）。

## File Structure

```
packages/shared/src/
├── schemas/payment.ts          # PAYMENT_PROVIDERS/PAYMENT_STATUSES/createPaymentSchema/CreatePaymentResult/PaymentPublic   (T1)
├── errors.ts                   # + PAYMENT_* 错误码                                                        (T1)
├── locales/{zh-CN,en-US}.ts    # + 支付错误文案                                                            (T1)
└── index.ts                    # export payment schema                                                     (T1)

apps/api/src/payments/
├── payments.module.ts          # 模块装配：adapters token + registry + services + controller                (T2)
├── payment-provider.interface.ts  # PaymentProviderAdapter / VerifiedPaymentCallback / RawCallbackRequest    (T2)
├── payment-provider.registry.ts   # 按名称取 adapter；PAYMENT_ADAPTERS token                                (T2)
├── payments.controller.ts      # POST /orders/:id/payments, stripe webhook, alipay notify                   (T2/T3/T4)
├── payments.service.ts         # createPayment 校验 + 建 Payment + 调 adapter + 失败标记 FAILED             (T2)
├── payment-settlement.service.ts  # applyCallback：验签结果 → 金额校验 → 幂等落账 → 订单 PAID               (T2)
├── payment-mappers.ts          # Payment → PaymentPublic                                                   (T2)
└── adapters/
    ├── stripe.provider.ts      # Checkout Session + webhook constructEvent                                  (T3)
    └── alipay.provider.ts      # RSA2 page.pay URL + notify 验签                                            (T4)

apps/api/src/main.ts            # rawBody: true                                                             (T3)
apps/api/src/app.module.ts      # import PaymentsModule                                                     (T2)
apps/api/package.json           # + stripe                                                                  (T3)

apps/web/src/
├── api/payments.ts             # useCreatePayment                                                          (T6)
├── features/pay/PayPage.tsx    # 渠道选择 + 创建支付 + 重定向 + 截止倒计时                                  (T6)
├── router.tsx                  # /orders/:id/pay（受保护）                                                 (T6)
├── features/orders/OrderDetailPage.tsx  # 去支付接线 + ?paid=1 轮询/手动刷新                                 (T7)
└── i18n/{zh-CN,en-US}.ts       # pay 段 + orders 支付相关键                                                 (T6/T7)

apps/web/test/pay-page.spec.tsx            # T6
apps/web/test/order-detail.spec.tsx        # T7 追加
apps/api/test/payments.e2e-spec.ts         # T2/T3/T4/T5（按任务追加）
.env.example / README.md                  # T8
```

**Produces（M5 之后复用）：** `createPaymentSchema`/`CreatePaymentResult`/`PaymentPublic`；`PaymentProviderAdapter` 接口；`POST /api/orders/:id/payments`；Stripe webhook / 支付宝 notify 端点；`/orders/:id/pay` 支付页。

---

### Task 1: shared 支付契约 + 错误码/文案

**Files:**
- Create: `packages/shared/src/schemas/payment.ts`, `packages/shared/src/schemas/payment.spec.ts`
- Modify: `packages/shared/src/index.ts`, `packages/shared/src/errors.ts`, `packages/shared/src/locales/zh-CN.ts`, `packages/shared/src/locales/en-US.ts`

**Interfaces:**
- Produces（T2/T6 依赖）:
  - `PAYMENT_PROVIDERS = ['ALIPAY', 'STRIPE'] as const`；`PaymentProviderName`
  - `PAYMENT_STATUSES = ['PENDING','SUCCESS','FAILED','REFUNDED'] as const`；`PaymentStatusName`
  - `createPaymentSchema = z.object({ provider: z.enum(PAYMENT_PROVIDERS) })`；`CreatePaymentInput`
  - `CreatePaymentResult = { paymentId: string; provider: PaymentProviderName; payUrl: string }`
  - `PaymentPublic = { id, orderId, provider, amount: number, status, externalTradeNo: string|null, createdAt: string, paidAt: string|null }`
  - 错误码：`PAYMENT_NOT_FOUND` / `PAYMENT_CALLBACK_INVALID` / `PAYMENT_AMOUNT_MISMATCH` / `PAYMENT_NOT_CONFIGURED` / `PAYMENT_ORDER_NOT_PAYABLE` / `PAYMENT_ALREADY_PAID`（后两个供前端 toast 用）

- [ ] **Step 1: 写失败测试**

`packages/shared/src/schemas/payment.spec.ts`：

```ts
import { describe, expect, it } from 'vitest';
import { createPaymentSchema, PAYMENT_PROVIDERS, PAYMENT_STATUSES } from './payment.js';

describe('payment schema', () => {
  it('渠道与状态枚举与 Prisma 一致', () => {
    expect(PAYMENT_PROVIDERS).toEqual(['ALIPAY', 'STRIPE']);
    expect(PAYMENT_STATUSES).toEqual(['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED']);
  });

  it('createPaymentSchema 只接受合法渠道', () => {
    expect(createPaymentSchema.parse({ provider: 'ALIPAY' })).toEqual({ provider: 'ALIPAY' });
    expect(createPaymentSchema.parse({ provider: 'STRIPE' })).toEqual({ provider: 'STRIPE' });
    expect(() => createPaymentSchema.parse({ provider: 'PAYPAL' })).toThrow();
  });
});
```

`packages/shared/src/locales/locales.spec.ts` 已有 zh/en parity；确保新增 key 双语都加（否则该测试失败，即本任务的 RED 之一）。

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/shared test`
Expected: FAIL（payment 模块不存在）。

- [ ] **Step 3: 实现**

`schemas/payment.ts` 按 Interfaces 实现（`import { z } from 'zod'`，类型用 `z.infer`/interface 导出）。`index.ts` 追加 `export * from './schemas/payment.js';`。

`errors.ts` 的 `ErrorCodes` 追加：

```ts
PAYMENT_NOT_FOUND: 'PAYMENT_NOT_FOUND',
PAYMENT_CALLBACK_INVALID: 'PAYMENT_CALLBACK_INVALID',
PAYMENT_AMOUNT_MISMATCH: 'PAYMENT_AMOUNT_MISMATCH',
PAYMENT_NOT_CONFIGURED: 'PAYMENT_NOT_CONFIGURED',
PAYMENT_ORDER_NOT_PAYABLE: 'PAYMENT_ORDER_NOT_PAYABLE',
PAYMENT_ALREADY_PAID: 'PAYMENT_ALREADY_PAID',
```

`locales/zh-CN.ts` / `en-US.ts` 的 `errors` 段追加（语义化文案）：

```ts
PAYMENT_NOT_FOUND: '支付单不存在',
PAYMENT_CALLBACK_INVALID: '支付回调校验失败',
PAYMENT_AMOUNT_MISMATCH: '支付金额不一致',
PAYMENT_NOT_CONFIGURED: '支付渠道未配置',
PAYMENT_ORDER_NOT_PAYABLE: '该订单当前不可支付',
PAYMENT_ALREADY_PAID: '订单已支付',
// en: 'Payment not found' / 'Invalid payment callback' / 'Payment amount mismatch' /
//     'Payment provider is not configured' / 'This order cannot be paid now' / 'Order already paid'
```

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/shared test && pnpm --filter @gm/shared build`
Expected: PASS（含现有 locales parity）。

- [ ] **Step 5: Commit**

```bash
git add packages/shared
git commit -m "feat(shared): payment contracts and error codes"
```

---

### Task 2: payments 模块骨架 + Provider 接口/注册表 + 创建支付端点 + 结算服务

**Files:**
- Create: `apps/api/src/payments/payment-provider.interface.ts`, `payment-provider.registry.ts`, `payments.service.ts`, `payment-settlement.service.ts`, `payment-mappers.ts`, `payments.controller.ts`, `payments.module.ts`, `apps/api/test/payments.e2e-spec.ts`
- Modify: `apps/api/src/app.module.ts`, `packages/shared/src/locales/*`（如需补文案）

**Interfaces:**
- Consumes: `@gm/shared` 支付契约/错误码；`PrismaService`；`OrderStateMachine`；`OrdersModule`（导出 state machine 或直接 import module）。
- Produces（T3/T4/T5/T6 依赖）:
  - `PaymentProviderAdapter`（见 Global Constraints / 下方代码）；注入 token `PAYMENT_ADAPTERS: PaymentProviderAdapter[]`
  - `PaymentProviderRegistry.get(provider): PaymentProviderAdapter`（未实现/未配置 → 503 `PAYMENT_NOT_CONFIGURED`）
  - `PaymentsService.create(userId, orderId, provider): Promise<CreatePaymentResult>`
  - `PaymentSettlementService.applyCallback(cb: VerifiedPaymentCallback): Promise<void>`
  - HTTP `POST /api/orders/:id/payments` body `{provider}` → 201 `CreatePaymentResult`（需登录、订单属于本人）
  - `PaymentsModule` 被 `AppModule` import

- [ ] **Step 1: 写失败测试**

`apps/api/test/payments.e2e-spec.ts`（本任务先覆盖创建支付；T3/T4/T5 追加回调用例）：

```ts
import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { PAYMENT_ADAPTERS } from '../src/payments/payment-provider.registry.js';
import type { PaymentProviderAdapter } from '../src/payments/payment-provider.interface.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

const fakeAdapter: PaymentProviderAdapter = {
  name: 'ALIPAY',
  async create(ctx) {
    return { payUrl: `https://pay.test/${ctx.paymentId}` };
  },
  async verifyCallback() {
    throw new Error('not used in this task');
  },
};

describe('payments', () => {
  let app: INestApplication;
  const prisma: PrismaClient = createTestPrisma();

  beforeAll(async () => {
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PAYMENT_ADAPTERS)
      .useValue([fakeAdapter])
      .compile();
    app = mod.createNestApplication({ rawBody: true });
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

  async function createOrder(token: string): Promise<string> {
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const address = await prisma.address.create({
      data: { userId, receiverName: '张三', phone: '13800138000', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号', isDefault: true },
    });
    const res = await auth(request(app.getHttpServer()).post('/api/orders'), token).send({
      addressId: address.id,
      items: [{ skuId: 'sku-1', quantity: 1 }],
    });
    return res.body.id as string;
  }

  it('创建支付：201 + Payment PENDING + payUrl；金额取订单总额', async () => {
    const token = await userToken();
    const orderId = await createOrder(token);
    const res = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'ALIPAY' });
    expect(res.status).toBe(201);
    expect(res.body.payUrl).toContain('https://pay.test/');
    expect(res.body.provider).toBe('ALIPAY');
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: res.body.paymentId } });
    expect(payment.status).toBe('PENDING');
    expect(Number(payment.amount)).toBe(399);
  });

  it('非本人订单 → 404；非待付款订单 → 400 PAYMENT_ORDER_NOT_PAYABLE；非法渠道 → 400', async () => {
    const token = await userToken();
    const orderId = await createOrder(token);
    const otherToken = await userToken('other@b.com');
    const notMine = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/payments`), otherToken).send({ provider: 'ALIPAY' });
    expect(notMine.status).toBe(404);
    expect(notMine.body.code).toBe('ORDER_NOT_FOUND');

    const cancelled = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/cancel`), token);
    expect(cancelled.status).toBe(200);
    const badState = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'ALIPAY' });
    expect(badState.status).toBe(400);
    expect(badState.body.code).toBe('PAYMENT_ORDER_NOT_PAYABLE');

    const badProvider = await auth(request(app.getHttpServer()).post(`/api/orders/${await createOrder(token)}/payments`), token).send({ provider: 'PAYPAL' });
    expect(badProvider.status).toBe(400);
  });

  it('过 cancelDeadline 的订单不可支付', async () => {
    const token = await userToken();
    const orderId = await createOrder(token);
    await prisma.order.update({ where: { id: orderId }, data: { cancelDeadline: new Date(Date.now() - 60_000) } });
    const res = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'ALIPAY' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('PAYMENT_ORDER_NOT_PAYABLE');
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/payments.e2e-spec.ts`
Expected: FAIL（`payments` 模块不存在 / 404）。

- [ ] **Step 3: 实现**

`payment-provider.interface.ts`：

```ts
import type { PaymentProviderName } from '@gm/shared';

export interface PaymentCreateContext {
  paymentId: string;
  orderId: string;
  orderNo: string;
  amount: number; // 元
  subject: string;
}

export interface PaymentCreateResult {
  payUrl: string;
}

export interface RawCallbackRequest {
  headers: Record<string, string | string[] | undefined>;
  rawBody?: Buffer;
  body: unknown;
}

export interface VerifiedPaymentCallback {
  paymentId: string;        // 我们的 Payment.id（out_trade_no / metadata.paymentId）
  externalTradeNo: string;  // 渠道流水号
  amount: number;           // 元
  success: boolean;
  raw: unknown;             // 回调原文存档
}

export interface PaymentProviderAdapter {
  readonly name: PaymentProviderName;
  create(ctx: PaymentCreateContext): Promise<PaymentCreateResult>;
  verifyCallback(req: RawCallbackRequest): Promise<VerifiedPaymentCallback>;
}
```

`payment-provider.registry.ts`：

```ts
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ErrorCodes, type PaymentProviderName } from '@gm/shared';
import type { PaymentProviderAdapter } from './payment-provider.interface.js';

export const PAYMENT_ADAPTERS = Symbol('PAYMENT_ADAPTERS');

@Injectable()
export class PaymentProviderRegistry {
  private readonly byName: Map<PaymentProviderName, PaymentProviderAdapter>;
  constructor(adapters: PaymentProviderAdapter[]) {
    this.byName = new Map(adapters.map((a) => [a.name, a]));
  }
  get(provider: PaymentProviderName): PaymentProviderAdapter {
    const adapter = this.byName.get(provider);
    if (!adapter) {
      throw new ServiceUnavailableException({ code: ErrorCodes.PAYMENT_NOT_CONFIGURED, message: `Provider ${provider} not configured` });
    }
    return adapter;
  }
}
```

`payments.service.ts`：

```ts
@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService, private readonly registry: PaymentProviderRegistry) {}

  async create(userId: string, orderId: string, provider: PaymentProviderName): Promise<CreatePaymentResult> {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, userId } });
    if (!order) throw new NotFoundException({ code: ErrorCodes.ORDER_NOT_FOUND, message: 'Order not found' });
    const payable = order.status === 'PENDING_PAYMENT' && (!order.cancelDeadline || order.cancelDeadline.getTime() > Date.now());
    if (!payable) throw new BadRequestException({ code: ErrorCodes.PAYMENT_ORDER_NOT_PAYABLE, message: 'Order not payable' });
    const adapter = this.registry.get(provider); // 未配置 → 503
    const payment = await this.prisma.payment.create({
      data: { orderId: order.id, provider, amount: order.totalAmount, status: 'PENDING' },
    });
    try {
      const { payUrl } = await adapter.create({
        paymentId: payment.id,
        orderId: order.id,
        orderNo: order.orderNo,
        amount: Number(order.totalAmount),
        subject: `好物集市订单 ${order.orderNo}`,
      });
      return { paymentId: payment.id, provider, payUrl };
    } catch (e) {
      await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } }).catch(() => undefined);
      throw e;
    }
  }
}
```

`payment-settlement.service.ts`：

```ts
@Injectable()
export class PaymentSettlementService {
  constructor(private readonly prisma: PrismaService, private readonly stateMachine: OrderStateMachine) {}

  async applyCallback(cb: VerifiedPaymentCallback): Promise<void> {
    const payment = await this.prisma.payment.findUnique({ where: { id: cb.paymentId } });
    if (!payment) throw new BadRequestException({ code: ErrorCodes.PAYMENT_NOT_FOUND, message: 'Payment not found' });
    if (payment.status === 'SUCCESS') return; // 幂等：重复回调直接 ack
    if (Math.abs(Number(payment.amount) - cb.amount) > 0.001) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_AMOUNT_MISMATCH, message: 'Amount mismatch' });
    }
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: {
          status: cb.success ? 'SUCCESS' : 'FAILED',
          externalTradeNo: cb.externalTradeNo,
          callbackRaw: cb.raw as object,
          ...(cb.success ? { paidAt: new Date() } : {}),
        },
      });
      if (updated.count !== 1 || !cb.success) return;
      const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId } });
      if (order.status === 'PENDING_PAYMENT') {
        await this.stateMachine.transition(tx, order, 'PAID', 'SYSTEM', `paid via ${payment.provider} ${cb.externalTradeNo}`);
      }
      // 已取消/已完成等非待付款状态：只记录 Payment 成功，不迁移（真实环境应退款，二期）
    });
  }
}
```

`payment-mappers.ts`：`toPaymentPublic(p: Payment): PaymentPublic`（amount `Number()`、时间 `toISOString()`）。

`payments.controller.ts`（本任务仅创建端点；webhook/notify 在 T3/T4 追加）：

```ts
@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly settlement: PaymentSettlementService,
    private readonly registry: PaymentProviderRegistry,
  ) {}

  @Post('orders/:id/payments')
  create(
    @Req() req: AuthedRequest,
    @Param('id') orderId: string,
    @Body({ schema: createPaymentSchema }) body: CreatePaymentInput,
  ) {
    return this.payments.create(req.user.id, orderId, body.provider);
  }
}
```

`payments.module.ts`：

```ts
@Module({
  imports: [OrdersModule], // 需要 OrderStateMachine（确保 OrdersModule exports 它）
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PaymentSettlementService,
    PaymentProviderRegistry,
    { provide: PAYMENT_ADAPTERS, useValue: [] }, // T3/T4 用真实 adapters 替换为工厂
  ],
})
export class PaymentsModule {}
```

> `OrdersModule` 需 `exports: [OrderStateMachine]`（若尚未导出则补）。`AppModule` 增加 `PaymentsModule` import。注意：`PAYMENT_ADAPTERS` 为空时 registry 查找会 503；T2 测试通过 `overrideProvider(PAYMENT_ADAPTERS)` 注入 fake。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run test/payments.e2e-spec.ts`
Expected: PASS（3 例）。

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "feat(api): payments module with provider abstraction and create endpoint"
```

---

### Task 3: Stripe 渠道（Checkout Session + raw-body webhook 验签）

**Files:**
- Create: `apps/api/src/payments/adapters/stripe.provider.ts`
- Modify: `apps/api/src/payments/payments.module.ts`（注入真实 Stripe adapter；env 缺失时不注册）、`apps/api/src/main.ts`（`rawBody: true`）、`apps/api/src/payments/payments.controller.ts`（webhook 端点）、`apps/api/package.json`（+`stripe`）、`apps/api/test/payments.e2e-spec.ts`（追加用例）、`.env.example`（Stripe 键）

**Interfaces:**
- Consumes: T2 的 `PaymentProviderAdapter`/`PaymentSettlementService`/registry。
- Produces:
  - `StripeProvider implements PaymentProviderAdapter`：`name='STRIPE'`；`create()` → Checkout Session `url`；`verifyCallback()` → 用 `stripe.webhooks.constructEvent(rawBody, signature, STRIPE_WEBHOOK_SECRET)` 验签，处理 `checkout.session.completed`/`async_payment_succeeded`
  - `POST /api/payments/stripe/webhook`（无 auth，必须 raw body）→ 成功/幂等 200；验签失败/金额不符/未知 payment → 400（错误信封）
  - 环境变量：`STRIPE_SECRET_KEY`、`STRIPE_WEBHOOK_SECRET`、`APP_PUBLIC_URL`（默认 `http://localhost:5173`）、`STRIPE_CURRENCY`（默认 `cny`）

- [ ] **Step 1: 写失败测试（追加到 payments.e2e-spec.ts）**

```ts
import Stripe from 'stripe';

const WEBHOOK_SECRET = 'whsec_test_secret_for_unit_tests';
const STRIPE_KEY = 'sk_test_dummy_key_for_tests';

// 在 beforeAll 之前：
process.env.STRIPE_SECRET_KEY = STRIPE_KEY;
process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
process.env.APP_PUBLIC_URL = 'http://localhost:5173';

function stripeEventFor(paymentId: string, amountCents: number, sessionId = 'cs_test_1'): string {
  return JSON.stringify({
    id: 'evt_test_1',
    object: 'event',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: sessionId,
        object: 'checkout.session',
        amount_total: amountCents,
        currency: 'cny',
        payment_status: 'paid',
        metadata: { paymentId },
      },
    },
  });
}

async function createPendingPayment(token: string): Promise<{ orderId: string; paymentId: string }> {
  const orderId = await createOrder(token);
  const res = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'STRIPE' });
  expect(res.status).toBe(201);
  return { orderId, paymentId: res.body.paymentId };
}

it('Stripe webhook：验签通过 → Payment SUCCESS + 订单 PAID（历史 operator=SYSTEM）', async () => {
  const token = await userToken();
  const { orderId, paymentId } = await createPendingPayment(token);
  const payload = stripeEventFor(paymentId, 39900);
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  const res = await request(app.getHttpServer())
    .post('/api/payments/stripe/webhook')
    .set('Content-Type', 'application/json')
    .set('stripe-signature', signature)
    .send(payload);
  expect(res.status).toBe(200);
  const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  expect(payment.status).toBe('SUCCESS');
  expect(payment.externalTradeNo).toBe('cs_test_1');
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { history: true } });
  expect(order.status).toBe('PAID');
  expect(order.history.some((h) => h.toStatus === 'PAID' && h.operator === 'SYSTEM')).toBe(true);
});

it('Stripe webhook：重复回调幂等（只落账一次）', async () => {
  const token = await userToken();
  const { orderId, paymentId } = await createPendingPayment(token);
  const payload = stripeEventFor(paymentId, 39900);
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  for (const _ of [0, 1]) {
    const res = await request(app.getHttpServer()).post('/api/payments/stripe/webhook')
      .set('Content-Type', 'application/json').set('stripe-signature', signature).send(payload);
    expect(res.status).toBe(200);
  }
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { history: true } });
  expect(order.history.filter((h) => h.toStatus === 'PAID')).toHaveLength(1);
});

it('Stripe webhook：签名错误 → 400 PAYMENT_CALLBACK_INVALID；金额不符 → 400 PAYMENT_AMOUNT_MISMATCH', async () => {
  const token = await userToken();
  const { paymentId } = await createPendingPayment(token);
  const payload = stripeEventFor(paymentId, 39900);
  const bad = await request(app.getHttpServer()).post('/api/payments/stripe/webhook')
    .set('Content-Type', 'application/json').set('stripe-signature', 'bad_signature').send(payload);
  expect(bad.status).toBe(400);
  expect(bad.body.code).toBe('PAYMENT_CALLBACK_INVALID');

  const wrongAmount = stripeEventFor(paymentId, 100);
  const sig2 = Stripe.webhooks.generateTestHeaderString({ payload: wrongAmount, secret: WEBHOOK_SECRET });
  const mismatch = await request(app.getHttpServer()).post('/api/payments/stripe/webhook')
    .set('Content-Type', 'application/json').set('stripe-signature', sig2).send(wrongAmount);
  expect(mismatch.status).toBe(400);
  expect(mismatch.body.code).toBe('PAYMENT_AMOUNT_MISMATCH');
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/payments.e2e-spec.ts`
Expected: FAIL（webhook 404 / adapter 未注册）。

- [ ] **Step 3: 实现**

安装依赖：`pnpm --filter @gm/api add stripe`（若被 CodeBuddy shim 拦截：重试一次，再 `--config.hoist=false`）。

`main.ts`：`NestFactory.create(AppModule, { rawBody: true })`。

`stripe.provider.ts` 要点：

```ts
@Injectable()
export class StripeProvider implements PaymentProviderAdapter {
  readonly name = 'STRIPE';
  private readonly secretKey = process.env.STRIPE_SECRET_KEY;
  private readonly webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  private readonly appUrl = process.env.APP_PUBLIC_URL ?? 'http://localhost:5173';
  private readonly currency = process.env.STRIPE_CURRENCY ?? 'cny';

  async create(ctx: PaymentCreateContext): Promise<PaymentCreateResult> {
    if (!this.secretKey) throw new ServiceUnavailableException({ code: ErrorCodes.PAYMENT_NOT_CONFIGURED, message: 'STRIPE_SECRET_KEY missing' });
    const stripe = new Stripe(this.secretKey);
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: ctx.paymentId,
      metadata: { paymentId: ctx.paymentId, orderId: ctx.orderId, orderNo: ctx.orderNo },
      line_items: [{
        quantity: 1,
        price_data: {
          currency: this.currency,
          unit_amount: Math.round(ctx.amount * 100),
          product_data: { name: ctx.subject },
        },
      }],
      success_url: `${this.appUrl}/orders/${ctx.orderId}?paid=1`,
      cancel_url: `${this.appUrl}/orders/${ctx.orderId}/pay`,
    });
    if (!session.url) throw new ServiceUnavailableException({ code: ErrorCodes.PAYMENT_NOT_CONFIGURED, message: 'Stripe session url missing' });
    return { payUrl: session.url };
  }

  async verifyCallback(req: RawCallbackRequest): Promise<VerifiedPaymentCallback> {
    if (!this.webhookSecret) throw new ServiceUnavailableException({ code: ErrorCodes.PAYMENT_NOT_CONFIGURED, message: 'STRIPE_WEBHOOK_SECRET missing' });
    const signature = headerValue(req.headers['stripe-signature']);
    if (!signature || !req.rawBody) throw invalid();
    let event: Stripe.Event;
    try {
      event = new Stripe(this.secretKey ?? 'sk_test_placeholder').webhooks.constructEvent(req.rawBody, signature, this.webhookSecret);
    } catch {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_CALLBACK_INVALID, message: 'Invalid Stripe signature' });
    }
    if (event.type !== 'checkout.session.completed') throw invalid(); // 其它事件无需处理
    const session = event.data.object as Stripe.Checkout.Session;
    const paymentId = session.metadata?.paymentId;
    if (!paymentId) throw invalid();
    return {
      paymentId,
      externalTradeNo: session.id,
      amount: (session.amount_total ?? 0) / 100,
      success: session.payment_status === 'paid',
      raw: event,
    };
  }
}
```

`payments.controller.ts` 追加：

```ts
@Post('payments/stripe/webhook')
@HttpCode(HttpStatus.OK)
async stripeWebhook(@Req() req: RawBodyRequest<Request>): Promise<{ received: true }> {
  const adapter = this.registry.get('STRIPE');
  const cb = await adapter.verifyCallback({ headers: req.headers, rawBody: req.rawBody, body: req.body });
  await this.settlement.applyCallback(cb);
  return { received: true };
}
```

`payments.module.ts` 的 `PAYMENT_ADAPTERS` 改为工厂：返回 `process.env.STRIPE_SECRET_KEY || process.env.STRIPE_WEBHOOK_SECRET ? [new StripeProvider()] : []`（支付宝 adapter 在 T4 加入；测试通过 overrideProvider 注入 fake 时不受影响）。
> 注意：`createNestApplication({ rawBody: true })` 让 `req.rawBody` 可用（Nest 12 支持）；测试 app 已按 T2 写法开启。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run test/payments.e2e-spec.ts`
Expected: PASS（新增 3 例，全量不回归）。

- [ ] **Step 5: Commit**

```bash
git add apps/api pnpm-lock.yaml
git commit -m "feat(api): stripe checkout provider and webhook verification"
```

---

### Task 4: 支付宝渠道（RSA2 page.pay + notify 验签）

**Files:**
- Create: `apps/api/src/payments/adapters/alipay.provider.ts`, `apps/api/src/payments/alipay-signature.ts`
- Modify: `apps/api/src/payments/payments.module.ts`, `payments.controller.ts`, `apps/api/test/payments.e2e-spec.ts`（追加用例）

**Interfaces:**
- Produces:
  - `AlipayProvider implements PaymentProviderAdapter`：`create()` 用 RSA2 对 `alipay.trade.page.pay` 参数签名并拼接沙箱网关 URL；`verifyCallback()` 用支付宝公钥 `RSA-SHA256` 验签 notify form 参数
  - `POST /api/payments/alipay/notify`（无 auth，`application/x-www-form-urlencoded`）→ 验签/金额通过且落账成功返回纯文本 `success`，否则 `failure`（HTTP 200，支付宝约定）
  - env：`ALIPAY_APP_ID`、`ALIPAY_PRIVATE_KEY`（应用私钥 PKCS8 PEM）、`ALIPAY_PUBLIC_KEY`（支付宝公钥 PEM）、`ALIPAY_GATEWAY`（默认 `https://openapi-sandbox.dl.alipaydev.com/gateway.do`）、`ALIPAY_NOTIFY_URL`（默认 `${APP_PUBLIC_URL}/api/payments/alipay/notify`）、`APP_PUBLIC_URL`

- [ ] **Step 1: 写失败测试（追加到 payments.e2e-spec.ts）**

```ts
import { generateKeyPairSync, sign as rsaSign } from 'node:crypto';

const { publicKey: ALIPAY_PUBLIC_KEY, privateKey: ALIPAY_PRIVATE_KEY } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});
process.env.ALIPAY_APP_ID = '2021000000000000';
process.env.ALIPAY_PRIVATE_KEY = ALIPAY_PRIVATE_KEY;
process.env.ALIPAY_PUBLIC_KEY = ALIPAY_PUBLIC_KEY;
process.env.ALIPAY_GATEWAY = 'https://openapi-sandbox.dl.alipaydev.com/gateway.do';

/** 用「支付宝」私钥对 notify 参数签名（回放支付宝的 RSA2 规则） */
function signAlipayParams(params: Record<string, string>, privateKey: string): string {
  const content = Object.keys(params)
    .filter((k) => k !== 'sign' && k !== 'sign_type' && params[k] !== '')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return rsaSign('RSA-SHA256', Buffer.from(content, 'utf8'), privateKey).toString('base64');
}

function alipayNotify(paymentId: string, amount = '399.00'): Record<string, string> {
  const params: Record<string, string> = {
    app_id: '2021000000000000',
    charset: 'utf-8',
    trade_no: '2026111622001400000000000001',
    out_trade_no: paymentId,
    trade_status: 'TRADE_SUCCESS',
    total_amount: amount,
    sign_type: 'RSA2',
    notify_time: '2026-11-16 18:00:00',
  };
  params.sign = signAlipayParams(params, ALIPAY_PRIVATE_KEY);
  return params;
}

async function createAlipayPending(token: string): Promise<{ orderId: string; paymentId: string }> {
  const orderId = await createOrder(token);
  const res = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'ALIPAY' });
  expect(res.status).toBe(201);
  return { orderId, paymentId: res.body.paymentId };
}

it('支付宝 page.pay：返回带 sign 的沙箱网关 URL', async () => {
  const token = await userToken();
  const orderId = await createOrder(token);
  const res = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'ALIPAY' });
  expect(res.status).toBe(201);
  expect(res.body.payUrl).toContain('openapi-sandbox.dl.alipaydev.com/gateway.do');
  expect(res.body.payUrl).toContain('sign=');
  expect(decodeURIComponent(res.body.payUrl)).toContain('method=alipay.trade.page.pay');
});

it('支付宝 notify：验签通过 → Payment SUCCESS + 订单 PAID；重复 notify 幂等', async () => {
  const token = await userToken();
  const { orderId, paymentId } = await createAlipayPending(token);
  const params = alipayNotify(paymentId);
  const first = await request(app.getHttpServer()).post('/api/payments/alipay/notify').type('form').send(params);
  expect(first.status).toBe(200);
  expect(first.text).toBe('success');
  const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  expect(payment.status).toBe('SUCCESS');
  expect(payment.externalTradeNo).toBe('2026111622001400000000000001');
  expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('PAID');

  const again = await request(app.getHttpServer()).post('/api/payments/alipay/notify').type('form').send(params);
  expect(again.text).toBe('success');
});

it('支付宝 notify：签名错误/金额不符 → failure 且不落账', async () => {
  const token = await userToken();
  const { paymentId } = await createAlipayPending(token);
  const tampered = alipayNotify(paymentId);
  tampered.sign = 'AAAA';
  const bad = await request(app.getHttpServer()).post('/api/payments/alipay/notify').type('form').send(tampered);
  expect(bad.text).toBe('failure');
  expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('PENDING');

  const wrongAmount = alipayNotify(paymentId, '1.00');
  const mismatch = await request(app.getHttpServer()).post('/api/payments/alipay/notify').type('form').send(wrongAmount);
  expect(mismatch.text).toBe('failure');
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/api exec vitest run test/payments.e2e-spec.ts`
Expected: FAIL（adapter 未注册 / notify 404）。

- [ ] **Step 3: 实现**

`alipay-signature.ts`：

```ts
import { createSign, createVerify } from 'node:crypto';

/** 支付宝 RSA2 规则：剔除 sign/sign_type 与空值，按 key 字典序，k=v 用 & 连接（值不 URL 编码）。 */
export function alipaySignContent(params: Record<string, unknown>): string {
  return Object.keys(params)
    .filter((k) => k !== 'sign' && k !== 'sign_type' && params[k] !== undefined && params[k] !== '')
    .sort()
    .map((k) => `${k}=${String(params[k])}`)
    .join('&');
}

export function signRsa2(content: string, privateKeyPem: string): string {
  const signer = createSign('RSA-SHA256');
  signer.update(content, 'utf8');
  return signer.sign(privateKeyPem, 'base64');
}

export function verifyRsa2(content: string, signature: string, publicKeyPem: string): boolean {
  const verifier = createVerify('RSA-SHA256');
  verifier.update(content, 'utf8');
  try {
    return verifier.verify(publicKeyPem, signature, 'base64');
  } catch {
    return false;
  }
}
```

`alipay.provider.ts` 要点：

```ts
@Injectable()
export class AlipayProvider implements PaymentProviderAdapter {
  readonly name = 'ALIPAY';
  private readonly appId = process.env.ALIPAY_APP_ID;
  private readonly privateKey = process.env.ALIPAY_PRIVATE_KEY;
  private readonly alipayPublicKey = process.env.ALIPAY_PUBLIC_KEY;
  private readonly gateway = process.env.ALIPAY_GATEWAY ?? 'https://openapi-sandbox.dl.alipaydev.com/gateway.do';
  private readonly appUrl = process.env.APP_PUBLIC_URL ?? 'http://localhost:5173';

  async create(ctx: PaymentCreateContext): Promise<PaymentCreateResult> {
    if (!this.appId || !this.privateKey || !this.alipayPublicKey) throw new ServiceUnavailableException({ code: ErrorCodes.PAYMENT_NOT_CONFIGURED, message: 'Alipay env missing' });
    const params: Record<string, string> = {
      app_id: this.appId,
      method: 'alipay.trade.page.pay',
      format: 'JSON',
      charset: 'utf-8',
      sign_type: 'RSA2',
      timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
      version: '1.0',
      return_url: `${this.appUrl}/orders/${ctx.orderId}?paid=1`,
      notify_url: process.env.ALIPAY_NOTIFY_URL ?? `${this.appUrl}/api/payments/alipay/notify`,
      biz_content: JSON.stringify({
        out_trade_no: ctx.paymentId,
        product_code: 'FAST_INSTANT_TRADE_PAY',
        total_amount: ctx.amount.toFixed(2),
        subject: ctx.subject,
      }),
    };
    params.sign = signRsa2(alipaySignContent(params), this.privateKey);
    const qs = new URLSearchParams(params).toString(); // 传输时按 URL 编码拼接
    return { payUrl: `${this.gateway}?${qs}` };
  }

  async verifyCallback(req: RawCallbackRequest): Promise<VerifiedPaymentCallback> {
    if (!this.alipayPublicKey || !this.appId) throw new ServiceUnavailableException({ code: ErrorCodes.PAYMENT_NOT_CONFIGURED, message: 'Alipay env missing' });
    const body = (req.body ?? {}) as Record<string, string>;
    const signature = body.sign;
    if (!signature || !verifyRsa2(alipaySignContent(body), signature, this.alipayPublicKey)) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_CALLBACK_INVALID, message: 'Invalid Alipay signature' });
    }
    if (body.app_id !== this.appId) throw invalid();
    if (body.trade_status !== 'TRADE_SUCCESS' && body.trade_status !== 'TRADE_FINISHED') throw invalid();
    const amount = Number(body.total_amount);
    if (!Number.isFinite(amount) || !body.out_trade_no || !body.trade_no) throw invalid();
    return { paymentId: body.out_trade_no, externalTradeNo: body.trade_no, amount, success: true, raw: body };
  }
}
```

`payments.controller.ts` 追加 notify：

```ts
@Post('payments/alipay/notify')
@HttpCode(HttpStatus.OK)
async alipayNotify(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<string> {
  try {
    const adapter = this.registry.get('ALIPAY');
    const cb = await adapter.verifyCallback({ headers: req.headers, body: req.body });
    await this.settlement.applyCallback(cb);
    return 'success';
  } catch {
    // 支付宝约定：失败返回 failure 文本（HTTP 200），由其重试/告警
    return 'failure';
  }
}
```

`payments.module.ts`：`PAYMENT_ADAPTERS` 工厂返回已配置渠道的 adapters（env 存在才注册，Stripe 与支付宝各自判断）。测试 overrideProvider 仍可注入 fake（T2 用例不受影响）。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run test/payments.e2e-spec.ts`
Expected: PASS（新增 3 例）。

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "feat(api): alipay sandbox provider with rsa2 page pay and notify"
```

---

### Task 5: 结算边界加固（并发 / 已取消 / 未知支付 / 渠道故障）

**Files:**
- Modify: `apps/api/src/payments/payment-settlement.service.ts`, `payments.service.ts`, `apps/api/test/payments.e2e-spec.ts`

**Interfaces:**
- 强化 T2 已实现的 `applyCallback` 与 `create`：并发重复回调只落账一次；订单已取消时支付成功只记录 Payment、不迁移（返回 200/`success`）；未知 paymentId → 400 `PAYMENT_NOT_FOUND`；adapter 创建抛错 → Payment 标记 `FAILED` 且错误透传（503/500）。

- [ ] **Step 1: 写失败测试（追加）**

```ts
it('并发重复回调只落账一次（订单仅一条 PAID 历史）', async () => {
  const token = await userToken();
  const { orderId, paymentId } = await createAlipayPending(token);
  const params = alipayNotify(paymentId);
  await Promise.all([0, 1, 2].map(() => request(app.getHttpServer()).post('/api/payments/alipay/notify').type('form').send(params)));
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { history: true } });
  expect(order.history.filter((h) => h.toStatus === 'PAID')).toHaveLength(1);
});

it('订单已取消后才收到成功回调：Payment 记录 SUCCESS，但不做非法状态迁移', async () => {
  const token = await userToken();
  const { orderId, paymentId } = await createAlipayPending(token);
  await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/cancel`), token);
  const res = await request(app.getHttpServer()).post('/api/payments/alipay/notify').type('form').send(alipayNotify(paymentId));
  expect(res.text).toBe('success');
  expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('SUCCESS');
  expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('CANCELLED');
});

it('未知 paymentId 的回调 → failure / 400 PAYMENT_NOT_FOUND', async () => {
  const params = alipayNotify('payment-not-exist');
  const res = await request(app.getHttpServer()).post('/api/payments/alipay/notify').type('form').send(params);
  expect(res.text).toBe('failure');
});

it('渠道创建失败 → Payment 标记 FAILED 且返回错误', async () => {
  // 通过把 fake adapter 的 create 改为抛错来验证（需在独立测试模块中覆盖 provider）
  // 实现提示：本用例可用一个 BadAdapter 单独 build app（见 Step 3 测试模块写法）
});
```

- [ ] **Step 2: 运行确认失败/确认缺口**

Run: `pnpm --filter @gm/api exec vitest run test/payments.e2e-spec.ts`
Expected: 前两条可能已通过（T2 事务已保证），第 3 条应通过（结算抛 400 → notify catch → failure）；第 4 条需新增独立测试模块覆盖 adapter。

- [ ] **Step 3: 实现/补测试**

- 若 `applyCallback` 并发用例失败：确认 `updateMany({ where: { id, status: 'PENDING' } })` 在事务内执行、且 `Payment.externalTradeNo` 唯一；必要时对 `P2002` 冲突做幂等返回（catch 唯一冲突→视为已处理）。
- `create` 的 adapter 失败路径：把 `markFailed` 抽成私有方法并补单元式 e2e（独立 `Test.createTestingModule` 覆盖 `PAYMENT_ADAPTERS` 为 `[{ name:'ALIPAY', create: async () => { throw new ServiceUnavailableException(...) }, verifyCallback: ... }]`，断言 503 且库内 Payment.status='FAILED'）。
- 文档：在 `payment-settlement.service.ts` 注释明确「已取消订单收到成功回调 = 记录支付，人工/二期退款」。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/api exec vitest run test/payments.e2e-spec.ts`
Expected: PASS（全部支付用例）。

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "fix(api): harden payment settlement edge cases"
```

---

### Task 6: 前端支付页（渠道选择 → 创建支付 → 跳转托管收银台）

**Files:**
- Create: `apps/web/src/api/payments.ts`, `apps/web/src/features/pay/PayPage.tsx`, `apps/web/test/pay-page.spec.tsx`
- Modify: `apps/web/src/router.tsx`（`/orders/:id/pay` 受保护）, `apps/web/src/i18n/zh-CN.ts`, `.../en-US.ts`（`pay` 段）

**Interfaces:**
- Consumes: `useOrder`（现有）、`CreatePaymentResult`/`PaymentProviderName`（T1）、`errorMessage`/`ApiError`。
- Produces:
  - `useCreatePayment(orderId)`：`POST /orders/:orderId/payments` body `{provider}` → `CreatePaymentResult`（mutation，成功后 invalidate 订单详情/列表）
  - `/orders/:id/pay` 页面：订单不可支付（非 PENDING_PAYMENT/已过期）→ 提示 + 返回详情；可选支付宝/Stripe（radio cards，含沙箱/测试卡说明）；「去支付」→ mutation → `window.location.assign(payUrl)`；错误 → danger toast；截止时间倒计时展示（静态格式化 + 过期禁用）。

- [ ] **Step 1: 写失败测试**

`apps/web/test/pay-page.spec.tsx`：

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PayPage } from '../src/features/pay/PayPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };
const ORDER = {
  id: 'o1', orderNo: 'GM202611160001', status: 'PENDING_PAYMENT', totalAmount: 399,
  addressSnapshot: { receiverName: '张三' }, createdAt: '2026-11-16T08:30:00.000Z',
  paidAt: null, shippedAt: null, completedAt: null, cancelDeadline: '2026-11-16T09:00:00.000Z',
  items: [{ id: 'oi1', skuId: 's1', productId: 'p1', productNameSnapshot: '云感四件套', skuSpecSnapshot: '奶油白', priceSnapshot: 399, quantity: 1, imageUrlSnapshot: null }],
  history: [{ id: 'h1', fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'USER', note: null, createdAt: '2026-11-16T08:30:00.000Z' }],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function LocationProbe() {
  const location = useLocation();
  return <span data-testid="location">{location.pathname}{location.search}</span>;
}

function mockFetch(order: () => Response, payment: (body: unknown) => Response) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    if (url.includes('/api/orders/o1/payments')) {
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      return payment(body);
    }
    return order();
  });
}

function renderPay() {
  return render(
    <MemoryRouter initialEntries={['/orders/o1/pay']}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/orders/:id/pay" element={<PayPage />} />
              <Route path="/orders/:id" element={<div>ORDER DETAIL</div>} />
              <Route path="/orders" element={<div>ORDERS</div>} />
            </Routes>
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('PayPage', () => {
  it('渲染金额与渠道选项；默认选中支付宝', async () => {
    mockFetch(() => json(ORDER), () => json({ paymentId: 'pay1', provider: 'ALIPAY', payUrl: 'https://pay.test/1' }, 201));
    renderPay();
    expect(await screen.findByText('399.00')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /支付宝/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Stripe|信用卡/ })).not.toBeChecked();
    expect(screen.getByRole('button', { name: /去支付/ })).toBeEnabled();
  });

  it('选择 Stripe 后创建支付：POST body provider=STRIPE，并跳转 payUrl', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    const fetchMock = mockFetch(() => json(ORDER), () => json({ paymentId: 'pay1', provider: 'STRIPE', payUrl: 'https://checkout.stripe.test/1' }, 201));
    renderPay();
    await screen.findByText('399.00');
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: /Stripe|信用卡/ }));
    await user.click(screen.getByRole('button', { name: /去支付/ }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.test/1'));
    const post = fetchMock.mock.calls.find(([i, init]) => String(i).includes('/payments') && (init as RequestInit)?.method === 'POST')!;
    expect(JSON.parse(String((post[1] as RequestInit).body))).toEqual({ provider: 'STRIPE' });
    vi.unstubAllGlobals();
  });

  it('订单不可支付（已支付）→ 提示并跳订单详情；创建支付失败 → 错误 toast', async () => {
    mockFetch(() => json({ ...ORDER, status: 'PAID' }), () => json({}));
    renderPay();
    expect(await screen.findByText(/不可支付|已支付/)).toBeInTheDocument();
    expect(await screen.findByText('ORDER DETAIL')).toBeInTheDocument();

    vi.restoreAllMocks();
    mockFetch(() => json(ORDER), () => json({ code: 'PAYMENT_NOT_CONFIGURED', message: 'x' }, 503));
    renderPay();
    await screen.findByText('399.00');
    await userEvent.setup().click(screen.getByRole('button', { name: /去支付/ }));
    expect(await screen.findByText('支付渠道未配置')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/pay-page.spec.tsx`
Expected: FAIL（模块缺失）。

- [ ] **Step 3: 实现**

`api/payments.ts`：

```ts
export function useCreatePayment(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (provider: PaymentProviderName) =>
      apiFetchAuthed<CreatePaymentResult>(`/orders/${orderId}/payments`, { method: 'POST', json: { provider } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.order(orderId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.ordersRoot });
    },
  });
}
```

`PayPage` 要点：
1. `const { id = '' } = useParams()`；`useOrder(id)`；loading Spinner / error EmptyState。
2. 不可支付（`status !== 'PENDING_PAYMENT'` 或 `cancelDeadline` 已过期）→ 渲染提示（`t('pay.notPayable')` / `t('pay.expired')`）+ 链接回 `/orders/:id`（测试断言含「不可支付/已支付」并按 status 分支文案）。
3. 渠道 radio cards：`ALIPAY`（`t('pay.alipay')`，副文案 `t('pay.alipaySub')` 沙箱）、`STRIPE`（`t('pay.stripe')`，副文案 `t('pay.stripeSub')` 测试卡 4242…）。
4. 「去支付」按钮：`useCreatePayment(id)`，`onSuccess: (r) => window.location.assign(r.payUrl)`；`onError` → `toast.show(errorMessage(lang, code), 'danger')`。
5. 展示订单号、金额 `<Price>`、截止时间 `formatDateTime(cancelDeadline)`（复用 `lib/format`）。
6. i18n `pay` 段：`title/payAmount/orderNo/method/alipay/alipaySub/stripe/stripeSub/submit/submitting/notPayable/expired/backToOrder/secureTip`（zh/en）。
7. `router.tsx` 加受保护路由 `/orders/:id/pay`。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run`
Expected: 新用例 PASS，全量不回归。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): payment page with provider selection and checkout redirect"
```

---

### Task 7: 订单详情接线 + 支付返回轮询/刷新

**Files:**
- Modify: `apps/web/src/features/orders/OrderDetailPage.tsx`, `apps/web/src/api/orders.ts`（`useOrder` 支持 `refetchInterval` 参数）, `apps/web/test/order-detail.spec.tsx`, i18n `orders.pay*`/`payReturn*`

**Interfaces:**
- Consumes: T6 的 `/orders/:id/pay` 路由；`useOrder(id, { refetchInterval })`。
- Produces:
  - 订单详情 `PENDING_PAYMENT` 的「去支付」由占位 toast 改为 `navigate(`/orders/${id}/pay`)`；`取消订单` 保留。
  - 支付返回：URL 含 `?paid=1` 且订单非 PAID 时展示「支付结果确认中…」横幅 + 自动轮询（3s）+「刷新状态」按钮（calls `refetch`）；变为 PAID 后横幅切换为已支付提示。
  - `useOrder(id, options?: { refetchInterval?: number | false })` 透传给 `useQuery`。

- [ ] **Step 1: 写失败测试（追加到 order-detail.spec.tsx）**

```tsx
  it('去支付跳转支付页', async () => {
    mockFetch();
    renderDetail('/orders/o1');
    await screen.findByText('GM202611160001');
    await userEvent.setup().click(screen.getByRole('button', { name: /去支付/ }));
    expect(await screen.findByText('PAY PAGE')).toBeInTheDocument();
  });

  it('?paid=1 支付返回：显示确认中横幅，刷新后订单变已支付', async () => {
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
      if (url.includes('/auth/me')) return json(USER);
      calls += 1;
      const paid = { ...ORDER, status: 'PAID', paidAt: '2026-11-16T08:40:00.000Z', cancelDeadline: null };
      return json(calls > 2 ? paid : ORDER);
    });
    renderDetail('/orders/o1?paid=1');
    expect(await screen.findByText(/支付结果确认中/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /刷新状态/ }));
    await waitFor(() => expect(screen.getAllByText('待发货').length).toBeGreaterThan(0));
  });
```

（`renderDetail` 需支持传入 initialEntries 与增加 `/orders/:id/pay`、`/orders/:id` 路由的 probe，如 `PAY PAGE`。）

- [ ] **Step 2: 运行确认失败**

Run: `pnpm --filter @gm/web exec vitest run test/order-detail.spec.tsx`
Expected: 新增 2 例 FAIL（无跳转/无横幅）。

- [ ] **Step 3: 实现**

- `api/orders.ts`：`useOrder(id, options?: { refetchInterval?: number | false })` → `useQuery({ ..., refetchInterval: options?.refetchInterval })`。
- `OrderDetailPage`：
  - `const [params] = useSearchParams(); const paidReturn = params.get('paid') === '1';`
  - `const order = useOrder(id, { refetchInterval: paidReturn && order-not-paid ? 3000 : false })`（注意：先取 `useOrder(id)` 再条件？可简化为 `refetchInterval: paidReturn ? 3000 : false`，订单 PAID 后查询不再变化，轮询可保留但无副作用；更精确用函数式 `refetchInterval: (query) => (paidReturn && query.state.data?.status === 'PENDING_PAYMENT' ? 3000 : false)`）。
  - 横幅：`paidReturn && status !== 'PAID'` → `t('orders.payConfirming')` + 「刷新状态」按钮 `onClick={() => void order.refetch()}`；`paidReturn && status === 'PAID'` → `t('orders.payConfirmed')`。
  - 去支付按钮：`navigate(`/orders/${detail.id}/pay`)`（删除 `orders.paySoon` 使用；i18n 键可保留/删除视引用）。
- i18n 追加：`orders.payConfirming`、`orders.payConfirmed`、`orders.refreshStatus`；`pay.*` 已由 T6 添加。

- [ ] **Step 4: 运行确认通过**

Run: `pnpm --filter @gm/web exec vitest run && pnpm --filter @gm/web exec tsc --noEmit`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): wire order detail to payment page with return polling"
```

---

### Task 8: env 示例 + README 支付演示 + 全量回归

**Files:**
- Modify: `.env.example`, `README.md`

- [ ] **Step 1: `.env.example` 追加**

```dotenv
# ---- 支付（M4）----
APP_PUBLIC_URL=http://localhost:5173
# Stripe 测试模式（Dashboard → Developers → API keys / Webhooks）
STRIPE_SECRET_KEY=sk_test_xxx
STRIPE_WEBHOOK_SECRET=whsec_xxx
STRIPE_CURRENCY=cny
# 支付宝沙箱（开放平台沙箱应用；普通公钥模式）
ALIPAY_APP_ID=2021000000000000
ALIPAY_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
ALIPAY_PUBLIC_KEY="-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"
ALIPAY_GATEWAY=https://openapi-sandbox.dl.alipaydev.com/gateway.do
# 公网回调地址（ngrok）：不填则用 ${APP_PUBLIC_URL}/api/payments/alipay/notify
ALIPAY_NOTIFY_URL=
```

- [ ] **Step 2: README 追加「支付（M4）」段**

```markdown
## 支付（M4：支付宝沙箱 + Stripe 测试）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | /api/orders/:id/payments | 创建支付（body `{ provider: 'ALIPAY'\|'STRIPE' }`）→ `{ paymentId, provider, payUrl }` |
| POST | /api/payments/stripe/webhook | Stripe 回调（raw body + `Stripe-Signature`，仅 checkout.session.completed） |
| POST | /api/payments/alipay/notify | 支付宝异步通知（form-urlencoded + RSA2 验签，成功返回文本 `success`） |

### 本地演示
1. Stripe：`stripe listen --forward-to localhost:3000/api/payments/stripe/webhook`，把输出的 `whsec_...` 填入 `STRIPE_WEBHOOK_SECRET`；用测试卡 `4242 4242 4242 4242` 完成支付。
2. 支付宝：`ngrok http 3000`，把公网地址填入 `ALIPAY_NOTIFY_URL`（`https://xxx.ngrok-free.app/api/payments/alipay/notify`）；用沙箱买家账号在支付宝网关完成支付。
3. 前端：订单详情「去支付」→ `/orders/:id/pay` 选渠道 → 跳转托管收银台 → 支付后回到 `/orders/:id?paid=1`，页面轮询并展示支付结果。
4. 回调幂等：重复回调/重复 notify 不会重复落账（`Payment.externalTradeNo` 唯一 + 条件更新）。
```

- [ ] **Step 3: 全量回归**

```powershell
pnpm --filter @gm/shared build
pnpm --filter @gm/web exec tsc --noEmit
pnpm test
pnpm lint
pnpm build
```
Expected: shared / api / web 全部 PASS；lint 无错；build 成功。

- [ ] **Step 4: Commit**

```bash
git add .env.example README.md
git commit -m "docs: payment env example and local demo guide"
```

---

## Self-Review 记录

- **Spec 覆盖**：§7 支付双渠道（支付宝沙箱/Stripe 测试）✓（T3/T4）；回调验签 ✓（Stripe constructEvent、支付宝 RSA2）；幂等 ✓（T2/T5 唯一约束 + 条件更新 + 重复回调测试）；`Payment.callbackRaw` 存档 ✓；回调驱动 `PENDING_PAYMENT→PAID` ✓；§12 错误信封/错误码 ✓（T1 + 各任务负向用例）；§14 里程碑 4 ✓；README 演示说明 ✓（T8）。
- **占位符扫描**：无 TBD/TODO；「已取消订单收到成功回调只记录不迁移」是显式裁定（真实退款属二期），注释与测试已覆盖。
- **类型/契约一致性**：`PaymentProviderName`/`PaymentStatusName` 在 shared 定义、API 与 web 共用；`PaymentProviderAdapter` 契约在 T2 定义、T3/T4 实现、T6 前端只消费 `CreatePaymentResult`；`PaymentPublic` 由 T2 mapper 产出（供后续查询端点/调试复用）；`useOrder` 的 `refetchInterval` 扩展在 T7 明确。
- **已知取舍/边界**：创建支付每次新建 Payment（Ruling）；Stripe 货币默认 CNY 可用 env 覆盖；支付宝回调失败统一 `failure` 文本（支付宝约定）；轮询最多依赖用户停留页面（无 push）；真实退款、对账、多币种属 M7/后续。
