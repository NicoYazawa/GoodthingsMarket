import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import Stripe from 'stripe';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { PAYMENT_ADAPTERS } from '../src/payments/payment-provider.registry.js';
import type { PaymentProviderAdapter } from '../src/payments/payment-provider.interface.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

const STRIPE_WEBHOOK_SECRET = 'whsec_test_secret_for_unit_tests';
process.env.APP_PUBLIC_URL = 'http://localhost:5173';
process.env.STRIPE_SECRET_KEY = 'sk_test_dummy_key_for_tests';
process.env.STRIPE_WEBHOOK_SECRET = STRIPE_WEBHOOK_SECRET;
process.env.STRIPE_CURRENCY = 'cny';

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

describe('payments: stripe webhook', () => {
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

  function stripePayload(paymentId: string, amountCents: number, sessionId = 'cs_test_1'): string {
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
});
