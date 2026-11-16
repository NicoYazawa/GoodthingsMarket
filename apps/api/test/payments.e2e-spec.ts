import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { generateKeyPairSync, sign as rsaSign } from 'node:crypto';
import request from 'supertest';
import Stripe from 'stripe';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { PAYMENT_ADAPTERS } from '../src/payments/payment-provider.registry.js';
import { alipaySignContent, verifyRsa2 } from '../src/payments/alipay-signature.js';
import type { PaymentProviderAdapter } from '../src/payments/payment-provider.interface.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

const STRIPE_WEBHOOK_SECRET = 'whsec_test_secret_for_unit_tests';
const ALIPAY_APP_ID = '2021000000000000';
const { publicKey: ALIPAY_PUBLIC_KEY, privateKey: ALIPAY_PRIVATE_KEY } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

process.env.APP_PUBLIC_URL = 'http://localhost:5173';
process.env.STRIPE_SECRET_KEY = 'sk_test_dummy_key_for_tests';
process.env.STRIPE_WEBHOOK_SECRET = STRIPE_WEBHOOK_SECRET;
process.env.STRIPE_CURRENCY = 'cny';
process.env.ALIPAY_APP_ID = ALIPAY_APP_ID;
process.env.ALIPAY_PRIVATE_KEY = ALIPAY_PRIVATE_KEY;
process.env.ALIPAY_PUBLIC_KEY = ALIPAY_PUBLIC_KEY;
process.env.ALIPAY_GATEWAY = 'https://openapi-sandbox.dl.alipaydev.com/gateway.do';
delete process.env.ALIPAY_NOTIFY_URL;

const fakeAdapter: PaymentProviderAdapter = {
  name: 'ALIPAY',
  async create(ctx) {
    return { payUrl: `https://pay.test/${ctx.paymentId}` };
  },
  async verifyCallback() {
    throw new Error('not used in this suite');
  },
};

async function buildApp(overrideAdapters?: PaymentProviderAdapter[]): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (overrideAdapters) builder = builder.overrideProvider(PAYMENT_ADAPTERS).useValue(overrideAdapters);
  const mod = await builder.compile();
  // Nest 12 testing：首参非 HttpServer 时按 options 处理（类型声明需 cast）
  const app = mod.createNestApplication({ rawBody: true } as never);
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: validationExceptionFactory }));
  app.useGlobalFilters(new ErrorEnvelopeFilter());
  await app.init();
  return app;
}

async function seedCatalog(prisma: PrismaClient): Promise<void> {
  await resetDb(prisma);
  await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
  await prisma.product.create({
    data: {
      id: 'p1',
      categoryId: 'c1',
      status: 'ON_SALE',
      nameI18n: { zh: '云感四件套', en: 'Cloud' },
      descriptionI18n: { zh: 'd', en: 'd' },
      images: { create: [{ id: 'img1', url: 'https://example.com/1.jpg', sort: 0 }] },
      skus: { create: [{ id: 'sku-1', specName: '奶油白', price: 399, stock: 10, skuCode: 'BD-1' }] },
    },
  });
}

/** 与 app 绑定的测试助手（两个 suite 各自一份）。 */
function helpers(app: INestApplication, prisma: PrismaClient) {
  const server = () => app.getHttpServer();
  const auth = (r: request.Test, token: string) => r.set('Authorization', `Bearer ${token}`);

  async function userToken(email = 'a@b.com'): Promise<string> {
    const res = await request(server()).post('/api/auth/sign-up').send({ email, password: 'longenough1', name: 'U' });
    return res.body.accessToken as string;
  }

  async function createOrder(token: string): Promise<string> {
    const userId = (await prisma.user.findFirstOrThrow()).id;
    const address = await prisma.address.create({
      data: {
        userId,
        receiverName: '张三',
        phone: '13800138000',
        province: '浙江省',
        city: '杭州市',
        district: '西湖区',
        detail: '文一西路 100 号',
        isDefault: true,
      },
    });
    const res = await auth(request(server()).post('/api/orders'), token).send({
      addressId: address.id,
      items: [{ skuId: 'sku-1', quantity: 1 }],
    });
    return res.body.id as string;
  }

  return { server, auth, userToken, createOrder };
}

describe('payments: create endpoint', () => {
  let app: INestApplication;
  const prisma: PrismaClient = createTestPrisma();
  let api: ReturnType<typeof helpers>;

  beforeAll(async () => {
    app = await buildApp([fakeAdapter]);
    api = helpers(app, prisma);
  });
  beforeEach(async () => {
    await seedCatalog(prisma);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('创建支付：201 + Payment PENDING + payUrl；金额取订单总额', async () => {
    const token = await api.userToken();
    const orderId = await api.createOrder(token);
    const res = await api.auth(request(api.server()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'ALIPAY' });
    expect(res.status).toBe(201);
    expect(res.body.payUrl).toContain('https://pay.test/');
    expect(res.body.provider).toBe('ALIPAY');
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: res.body.paymentId } });
    expect(payment.status).toBe('PENDING');
    expect(Number(payment.amount)).toBe(399);
  });

  it('非本人订单 → 404；非待付款订单 → 400 PAYMENT_ORDER_NOT_PAYABLE；非法渠道 → 400', async () => {
    const token = await api.userToken();
    const orderId = await api.createOrder(token);
    const otherToken = await api.userToken('other@b.com');
    const notMine = await api.auth(request(api.server()).post(`/api/orders/${orderId}/payments`), otherToken).send({ provider: 'ALIPAY' });
    expect(notMine.status).toBe(404);
    expect(notMine.body.code).toBe('ORDER_NOT_FOUND');

    await api.auth(request(api.server()).post(`/api/orders/${orderId}/cancel`), token);
    const badState = await api.auth(request(api.server()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'ALIPAY' });
    expect(badState.status).toBe(400);
    expect(badState.body.code).toBe('PAYMENT_ORDER_NOT_PAYABLE');

    const badProvider = await api.auth(request(api.server()).post(`/api/orders/${await api.createOrder(token)}/payments`), token).send({ provider: 'PAYPAL' });
    expect(badProvider.status).toBe(400);
  });

  it('过 cancelDeadline 的订单不可支付', async () => {
    const token = await api.userToken();
    const orderId = await api.createOrder(token);
    await prisma.order.update({ where: { id: orderId }, data: { cancelDeadline: new Date(Date.now() - 60_000) } });
    const res = await api.auth(request(api.server()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'ALIPAY' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('PAYMENT_ORDER_NOT_PAYABLE');
  });

  it('未配置渠道 → 503 PAYMENT_NOT_CONFIGURED', async () => {
    const token = await api.userToken();
    const orderId = await api.createOrder(token);
    const res = await api.auth(request(api.server()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'STRIPE' });
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('PAYMENT_NOT_CONFIGURED');
  });
});

describe('payments: real adapters (stripe + alipay)', () => {
  let app: INestApplication;
  const prisma: PrismaClient = createTestPrisma();
  let api: ReturnType<typeof helpers>;
  const stripe = new Stripe('sk_test_dummy_key_for_tests');

  beforeAll(async () => {
    app = await buildApp();
    api = helpers(app, prisma);
  });
  beforeEach(async () => {
    await seedCatalog(prisma);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  function stripePayload(
    paymentId: string,
    amountCents: number,
    sessionId = 'cs_test_1',
    type = 'checkout.session.completed',
    paymentStatus = 'paid',
  ): string {
    return JSON.stringify({
      id: 'evt_test_1',
      object: 'event',
      type,
      data: {
        object: {
          id: sessionId,
          object: 'checkout.session',
          amount_total: amountCents,
          currency: 'cny',
          payment_status: paymentStatus,
          metadata: { paymentId, orderId: 'order-id-in-meta' },
        },
      },
    });
  }

  async function pendingStripePayment(token: string): Promise<{ orderId: string; paymentId: string }> {
    const orderId = await api.createOrder(token);
    const payment = await prisma.payment.create({
      data: { orderId, provider: 'STRIPE', amount: 399, status: 'PENDING' },
    });
    return { orderId, paymentId: payment.id };
  }

  function postWebhook(payload: string, signature: string) {
    return request(api.server())
      .post('/api/payments/stripe/webhook')
      .set('Content-Type', 'application/json')
      .set('stripe-signature', signature)
      .send(payload);
  }

  it('验签通过 → Payment SUCCESS + 订单 PAID（历史 operator=SYSTEM）', async () => {
    const token = await api.userToken();
    const { orderId, paymentId } = await pendingStripePayment(token);
    const payload = stripePayload(paymentId, 39900);
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: STRIPE_WEBHOOK_SECRET });
    const res = await postWebhook(payload, signature);
    expect(res.status).toBe(200);
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    expect(payment.status).toBe('SUCCESS');
    expect(payment.externalTradeNo).toBe('cs_test_1');
    expect(payment.callbackRaw).toBeTruthy();
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { history: true } });
    expect(order.status).toBe('PAID');
    expect(order.history.some((h) => h.toStatus === 'PAID' && h.operator === 'SYSTEM')).toBe(true);
  });

  it('重复回调幂等（只落账一次）', async () => {
    const token = await api.userToken();
    const { orderId, paymentId } = await pendingStripePayment(token);
    const payload = stripePayload(paymentId, 39900);
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: STRIPE_WEBHOOK_SECRET });
    for (const _ of [0, 1]) {
      const res = await postWebhook(payload, signature);
      expect(res.status).toBe(200);
    }
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { history: true } });
    expect(order.history.filter((h) => h.toStatus === 'PAID')).toHaveLength(1);
  });

  it('签名错误 → 400 PAYMENT_CALLBACK_INVALID；金额不符 → 400 PAYMENT_AMOUNT_MISMATCH；未知支付 → 400 PAYMENT_NOT_FOUND', async () => {
    const token = await api.userToken();
    const { paymentId } = await pendingStripePayment(token);
    const payload = stripePayload(paymentId, 39900);
    const bad = await postWebhook(payload, 'bad_signature');
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('PAYMENT_CALLBACK_INVALID');

    const wrongAmount = stripePayload(paymentId, 100);
    const sig2 = stripe.webhooks.generateTestHeaderString({ payload: wrongAmount, secret: STRIPE_WEBHOOK_SECRET });
    const mismatch = await postWebhook(wrongAmount, sig2);
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.code).toBe('PAYMENT_AMOUNT_MISMATCH');

    const unknown = stripePayload('payment-not-exist', 39900, 'cs_test_unknown');
    const sig3 = stripe.webhooks.generateTestHeaderString({ payload: unknown, secret: STRIPE_WEBHOOK_SECRET });
    const missing = await postWebhook(unknown, sig3);
    expect(missing.status).toBe(400);
    expect(missing.body.code).toBe('PAYMENT_NOT_FOUND');
  });

  it('raw body 验签：非规范化空白的 JSON 载荷也能验签成功（证明使用原始字节）', async () => {
    const token = await api.userToken();
    const { orderId, paymentId } = await pendingStripePayment(token);
    // 含缩进/换行：若服务端重新序列化 body，签名会失配
    const payload = JSON.stringify(
      {
        id: 'evt_ws',
        object: 'event',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_test_ws',
            object: 'checkout.session',
            amount_total: 39900,
            currency: 'cny',
            payment_status: 'paid',
            metadata: { paymentId },
          },
        },
      },
      null,
      2,
    );
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: STRIPE_WEBHOOK_SECRET });
    const res = await postWebhook(payload, signature);
    expect(res.status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('PAID');
  });

  it('async_payment_succeeded 事件也能结算', async () => {
    const token = await api.userToken();
    const { orderId, paymentId } = await pendingStripePayment(token);
    const payload = stripePayload(paymentId, 39900, 'cs_test_async', 'checkout.session.async_payment_succeeded');
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: STRIPE_WEBHOOK_SECRET });
    const res = await postWebhook(payload, signature);
    expect(res.status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('PAID');
  });

  it('其它合法事件 → 200 ack 且不落账（避免 Stripe 无意义重试）', async () => {
    const token = await api.userToken();
    const { paymentId } = await pendingStripePayment(token);
    const payload = JSON.stringify({ id: 'evt_other', object: 'event', type: 'payment_intent.succeeded', data: { object: {} } });
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: STRIPE_WEBHOOK_SECRET });
    const res = await postWebhook(payload, signature);
    expect(res.status).toBe(200);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('PENDING');
  });

  it('completed 但未支付 → 200 不落账；随后 async_payment_succeeded 才结算', async () => {
    const token = await api.userToken();
    const { orderId, paymentId } = await pendingStripePayment(token);
    const unpaidPayload = stripePayload(paymentId, 39900, 'cs_test_late', 'checkout.session.completed', 'unpaid');
    const unpaidSig = stripe.webhooks.generateTestHeaderString({ payload: unpaidPayload, secret: STRIPE_WEBHOOK_SECRET });
    const unpaidRes = await postWebhook(unpaidPayload, unpaidSig);
    expect(unpaidRes.status).toBe(200);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('PENDING');

    const paidPayload = stripePayload(paymentId, 39900, 'cs_test_late', 'checkout.session.async_payment_succeeded');
    const paidSig = stripe.webhooks.generateTestHeaderString({ payload: paidPayload, secret: STRIPE_WEBHOOK_SECRET });
    const paidRes = await postWebhook(paidPayload, paidSig);
    expect(paidRes.status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('PAID');
  });

  // ---------- 支付宝（真实 adapter，凭证为测试自生成 RSA 密钥对） ----------

  /** 复刻支付宝 RSA2 通知签名：剔 sign/sign_type/空值，key 字典序，k=v& 连接，RSA-SHA256。 */
  function signAlipayParams(params: Record<string, string>, privateKey: string): string {
    const content = Object.keys(params)
      .filter((key) => key !== 'sign' && key !== 'sign_type' && params[key] !== '')
      .sort()
      .map((key) => `${key}=${params[key]}`)
      .join('&');
    return rsaSign('RSA-SHA256', Buffer.from(content, 'utf8'), privateKey).toString('base64');
  }

  function alipayNotify(paymentId: string, amount = '399.00'): Record<string, string> {
    const params: Record<string, string> = {
      app_id: ALIPAY_APP_ID,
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
    const orderId = await api.createOrder(token);
    const res = await api.auth(request(api.server()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'ALIPAY' });
    expect(res.status).toBe(201);
    return { orderId, paymentId: res.body.paymentId };
  }

  it('支付宝 page.pay：返回 RSA2 签名正确的沙箱网关 URL（北京时间 timestamp/金额/notify_url）', async () => {
    const token = await api.userToken();
    const orderId = await api.createOrder(token);
    const res = await api.auth(request(api.server()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'ALIPAY' });
    expect(res.status).toBe(201);
    const url = new URL(res.body.payUrl);
    expect(url.origin + url.pathname).toContain('openapi-sandbox.dl.alipaydev.com/gateway.do');
    const params: Record<string, string> = Object.fromEntries(url.searchParams.entries());

    expect(params.method).toBe('alipay.trade.page.pay');
    expect(params.app_id).toBe(ALIPAY_APP_ID);
    const biz = JSON.parse(params.biz_content ?? '{}') as Record<string, string>;
    expect(biz.out_trade_no).toBe(res.body.paymentId);
    expect(biz.total_amount).toBe('399.00');
    expect(biz.product_code).toBe('FAST_INSTANT_TRADE_PAY');
    expect(params.notify_url).toContain('/api/payments/alipay/notify');

    // timestamp 必须是北京时间（UTC+8）且接近当前时刻
    const beijing = new Date(`${(params.timestamp ?? '').replace(' ', 'T')}+08:00`);
    expect(Number.isNaN(beijing.getTime())).toBe(false);
    expect(Math.abs(beijing.getTime() - Date.now())).toBeLessThan(15_000);

    // 用「支付宝公钥」验证请求签名（RSA2）
    expect(verifyRsa2(alipaySignContent(params), params.sign ?? '', ALIPAY_PUBLIC_KEY)).toBe(true);
  });

  it('支付宝 notify：验签通过 → Payment SUCCESS + 订单 PAID；重复 notify 幂等', async () => {
    const token = await api.userToken();
    const { orderId, paymentId } = await createAlipayPending(token);
    const params = alipayNotify(paymentId);

    const first = await request(api.server()).post('/api/payments/alipay/notify').type('form').send(params);
    expect(first.status).toBe(200);
    expect(first.text).toBe('success');
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    expect(payment.status).toBe('SUCCESS');
    expect(payment.externalTradeNo).toBe('2026111622001400000000000001');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('PAID');

    const again = await request(api.server()).post('/api/payments/alipay/notify').type('form').send(params);
    expect(again.text).toBe('success');
  });

  it('支付宝 notify：未知支付 / app_id 不匹配 → failure 且不落账', async () => {
    const unknown = await request(api.server()).post('/api/payments/alipay/notify').type('form').send(alipayNotify('payment-not-exist'));
    expect(unknown.text).toBe('failure');

    const token = await api.userToken();
    const { orderId, paymentId } = await createAlipayPending(token);
    const mismatchParams: Record<string, string> = {
      app_id: '9999000000000000',
      charset: 'utf-8',
      trade_no: '2026111622001400000000000009',
      out_trade_no: paymentId,
      trade_status: 'TRADE_SUCCESS',
      total_amount: '399.00',
      sign_type: 'RSA2',
      notify_time: '2026-11-16 18:00:00',
    };
    mismatchParams.sign = signAlipayParams(mismatchParams, ALIPAY_PRIVATE_KEY);
    const mismatched = await request(api.server()).post('/api/payments/alipay/notify').type('form').send(mismatchParams);
    expect(mismatched.text).toBe('failure');
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('PENDING');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe('PENDING_PAYMENT');
  });
  it('支付宝 notify：签名错误/金额不符 → failure 且不落账', async () => {
    const token = await api.userToken();
    const { paymentId } = await createAlipayPending(token);

    const tampered = alipayNotify(paymentId);
    tampered.sign = 'AAAA';
    const bad = await request(api.server()).post('/api/payments/alipay/notify').type('form').send(tampered);
    expect(bad.text).toBe('failure');
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('PENDING');

    const wrongAmount = alipayNotify(paymentId, '1.00');
    const mismatch = await request(api.server()).post('/api/payments/alipay/notify').type('form').send(wrongAmount);
    expect(mismatch.text).toBe('failure');
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('PENDING');
  });

  it('并发重复 notify 只落账一次（订单仅一条 PAID 历史）', async () => {
    const token = await api.userToken();
    const { orderId, paymentId } = await createAlipayPending(token);
    const params = alipayNotify(paymentId);
    const results = await Promise.all(
      [0, 1, 2].map(() => request(api.server()).post('/api/payments/alipay/notify').type('form').send(params)),
    );
    for (const res of results) expect(res.text).toBe('success');
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { history: true } });
    expect(order.history.filter((h) => h.toStatus === 'PAID')).toHaveLength(1);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('SUCCESS');
  });

  it('订单已取消后才收到成功回调：Payment 记录 SUCCESS，但不做非法状态迁移', async () => {
    const token = await api.userToken();
    const { orderId, paymentId } = await createAlipayPending(token);
    await api.auth(request(api.server()).post(`/api/orders/${orderId}/cancel`), token);
    const res = await request(api.server()).post('/api/payments/alipay/notify').type('form').send(alipayNotify(paymentId));
    expect(res.text).toBe('success');
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('SUCCESS');
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.status).toBe('CANCELLED');
  });
});

describe('payments: adapter failure', () => {
  let app: INestApplication;
  const prisma: PrismaClient = createTestPrisma();
  let api: ReturnType<typeof helpers>;

  const failingAdapter: PaymentProviderAdapter = {
    name: 'ALIPAY',
    async create() {
      throw new Error('provider down');
    },
    async verifyCallback() {
      throw new Error('not used');
    },
  };

  beforeAll(async () => {
    app = await buildApp([failingAdapter]);
    api = helpers(app, prisma);
  });
  beforeEach(async () => {
    await seedCatalog(prisma);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('渠道创建失败 → 500 且 Payment 被标记 FAILED（不留孤儿 PENDING）', async () => {
    const token = await api.userToken();
    const orderId = await api.createOrder(token);
    const res = await api
      .auth(request(api.server()).post(`/api/orders/${orderId}/payments`), token)
      .send({ provider: 'ALIPAY' });
    expect(res.status).toBe(500);
    const payments = await prisma.payment.findMany({ where: { orderId } });
    expect(payments).toHaveLength(1);
    expect(payments[0]?.status).toBe('FAILED');
  });
});
