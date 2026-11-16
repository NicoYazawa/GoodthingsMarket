import { BadRequestException, StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';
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
import { ErrorCodes } from '@gm/shared';

/**
 * 模拟测试（端到端业务仿真）：
 * 注册 → 浏览 → 加购 → 下单（扣库存）→ 创建支付 → 模拟渠道回调 → 管理员发货 → 确认收货 → 看板核对。
 * 外部依赖全部仿真：支付渠道用 fake adapter（无真实网络/签名），数据库用真实测试库。
 */
describe('journey: buyer + admin lifecycle simulation', () => {
  let app: INestApplication;
  const prisma: PrismaClient = createTestPrisma();

  const fakeAdapter: PaymentProviderAdapter = {
    name: 'ALIPAY',
    async create(ctx) {
      return { payUrl: `https://pay.test/${ctx.paymentId}` };
    },
    async verifyCallback(req) {
      const body = req.body as { paymentId?: string } | undefined;
      if (!body?.paymentId) {
        throw new BadRequestException({ code: ErrorCodes.PAYMENT_CALLBACK_INVALID, message: 'missing paymentId' });
      }
      const payment = await prisma.payment.findUnique({ where: { id: body.paymentId } });
      if (!payment) {
        throw new BadRequestException({ code: ErrorCodes.PAYMENT_NOT_FOUND, message: 'payment not found' });
      }
      return {
        paymentId: payment.id,
        externalTradeNo: `trade-${payment.id}`,
        amount: Number(payment.amount),
        success: true,
        raw: { simulated: true },
      };
    },
  };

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
        nameI18n: { zh: '云感四件套', en: 'Cloud Bedding' },
        descriptionI18n: { zh: '亲肤', en: 'soft' },
        images: { create: [{ id: 'img1', url: 'https://example.com/1.jpg', sort: 0 }] },
        skus: { create: [{ id: 'sku-1', specName: '奶油白', price: 399, stock: 10, skuCode: 'BD-1' }] },
      },
    });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  const api = () => app.getHttpServer();
  const auth = (r: request.Test, token: string) => r.set('Authorization', `Bearer ${token}`);

  it('完整仿真：注册→浏览→加购→下单→支付回调→发货→收货→看板', async () => {
    // 1) 买家注册
    const signUp = await request(api()).post('/api/auth/sign-up').send({
      email: 'journey@b.com',
      password: 'longenough1',
      name: 'Journey Buyer',
    });
    expect(signUp.status).toBe(201);
    const buyer = signUp.body.accessToken as string;

    // 2) 浏览商品列表与详情
    const list = await request(api()).get('/api/products');
    expect(list.status).toBe(200);
    expect(list.body.items.map((item: { id: string }) => item.id)).toContain('p1');
    const detail = await request(api()).get('/api/products/p1');
    expect(detail.status).toBe(200);
    expect(detail.body.skus[0]).toMatchObject({ id: 'sku-1', stock: 10 });

    // 3) 加购
    const add = await auth(request(api()).post('/api/cart/items'), buyer).send({ skuId: 'sku-1', quantity: 1 });
    expect(add.status).toBe(201);
    const cart = await auth(request(api()).get('/api/cart'), buyer);
    expect(cart.body).toMatchObject({ totalAmount: 399 });

    // 4) 收货地址 + 下单（扣库存）
    const address = await auth(request(api()).post('/api/addresses'), buyer).send({
      receiverName: '张三',
      phone: '13800138000',
      province: '浙江省',
      city: '杭州市',
      district: '西湖区',
      detail: '文一西路 100 号',
      isDefault: true,
    });
    expect(address.status).toBe(201);
    const order = await auth(request(api()).post('/api/orders'), buyer).send({
      addressId: address.body.id,
      items: [{ skuId: 'sku-1', quantity: 1 }],
    });
    expect(order.status).toBe(201);
    const orderId = order.body.id as string;
    expect(order.body).toMatchObject({ status: 'PENDING_PAYMENT', totalAmount: 399 });
    expect((await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-1' } })).stock).toBe(9);
    const cartAfterOrder = await auth(request(api()).get('/api/cart'), buyer);
    expect(cartAfterOrder.body.items).toHaveLength(0);

    // 5) 创建支付 + 模拟渠道异步回调
    const payment = await auth(request(api()).post(`/api/orders/${orderId}/payments`), buyer).send({ provider: 'ALIPAY' });
    expect(payment.status).toBe(201);
    expect(payment.body.payUrl).toContain('/pay.test/');
    const paymentId = payment.body.paymentId as string;
    const notify = await request(api()).post('/api/payments/alipay/notify').send({ paymentId });
    expect(notify.status).toBe(200);
    expect(notify.text).toBe('success');
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } })).status).toBe('SUCCESS');
    const paidOrder = await auth(request(api()).get(`/api/orders/${orderId}`), buyer);
    expect(paidOrder.body.status).toBe('PAID');
    expect(paidOrder.body.history.filter((h: { operator: string }) => h.operator === 'SYSTEM')).toHaveLength(1);

    // 6) 管理员发货（模拟管理员账号 + 物流单号）
    const adminSignUp = await request(api()).post('/api/auth/sign-up').send({
      email: 'journey-admin@b.com',
      password: 'longenough1',
      name: 'Admin',
    });
    await prisma.user.update({ where: { email: 'journey-admin@b.com' }, data: { role: 'ADMIN' } });
    const admin = adminSignUp.body.accessToken as string;
    const shipped = await auth(request(api()).post(`/api/admin/orders/${orderId}/ship`), admin).send({
      trackingNo: 'SF-JOURNEY-1',
      carrier: '顺丰',
    });
    expect(shipped.status).toBe(200);
    expect(shipped.body.order.status).toBe('SHIPPED');
    expect(shipped.body.order.trackingNo).toBe('SF-JOURNEY-1');

    // 7) 买家确认收货
    const received = await auth(request(api()).post(`/api/orders/${orderId}/confirm-receipt`), buyer);
    expect(received.status).toBe(200);
    const finalOrder = await auth(request(api()).get(`/api/orders/${orderId}`), buyer);
    expect(finalOrder.body.status).toBe('COMPLETED');
    expect(finalOrder.body.trackingNo).toBe('SF-JOURNEY-1');
    expect(finalOrder.body.history.map((h: { toStatus: string }) => h.toStatus)).toEqual([
      'PENDING_PAYMENT',
      'PAID',
      'SHIPPED',
      'COMPLETED',
    ]);

    // 8) 看板核对（同一订单计入 GMV 与漏斗）
    const dashboard = await auth(request(api()).get('/api/admin/analytics?days=7'), admin);
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.kpis.gmvToday).toBe(399);
    expect(dashboard.body.kpis.ordersToday).toBe(1);
    expect(dashboard.body.kpis.paidConversionToday).toBe(100);
    const paidStage = dashboard.body.funnel.find((stage: { stage: string }) => stage.stage === 'PAID');
    expect(paidStage.count).toBe(1);
    const funnelCounts = dashboard.body.funnel.map((stage: { count: number }) => stage.count);
    expect(funnelCounts).toEqual([...funnelCounts].sort((a, b) => b - a)); // 漏斗单调不增
  });
});
