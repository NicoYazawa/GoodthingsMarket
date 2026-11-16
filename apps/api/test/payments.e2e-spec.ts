import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorEnvelopeFilter } from '../src/common/error-envelope.filter.js';
import { validationExceptionFactory } from '../src/common/validation.js';
import { PAYMENT_ADAPTERS } from '../src/payments/payment-provider.registry.js';
import type { PaymentProviderAdapter } from '../src/payments/payment-provider.interface.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

process.env.APP_PUBLIC_URL = 'http://localhost:5173';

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
    app = mod.createNestApplication({ rawBody: true } as never);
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
        id: 'p1',
        categoryId: 'c1',
        status: 'ON_SALE',
        nameI18n: { zh: '云感四件套', en: 'Cloud' },
        descriptionI18n: { zh: 'd', en: 'd' },
        images: { create: [{ id: 'img1', url: 'https://example.com/1.jpg', sort: 0 }] },
        skus: { create: [{ id: 'sku-1', specName: '奶油白', price: 399, stock: 10, skuCode: 'BD-1' }] },
      },
    });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  async function userToken(email = 'a@b.com'): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/auth/sign-up').send({ email, password: 'longenough1', name: 'U' });
    return res.body.accessToken as string;
  }
  const auth = (r: request.Test, t: string) => r.set('Authorization', `Bearer ${t}`);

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

  it('未配置渠道 → 503 PAYMENT_NOT_CONFIGURED', async () => {
    const token = await userToken();
    const orderId = await createOrder(token);
    const res = await auth(request(app.getHttpServer()).post(`/api/orders/${orderId}/payments`), token).send({ provider: 'STRIPE' });
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('PAYMENT_NOT_CONFIGURED');
  });
});
