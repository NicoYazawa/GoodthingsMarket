import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OrdersScheduler } from '../src/orders/orders.scheduler.js';
import { OrderStateMachine } from '../src/orders/order-state-machine.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('OrdersScheduler', () => {
  const prisma: PrismaClient = createTestPrisma();
  let scheduler: OrdersScheduler;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      providers: [OrdersScheduler, OrderStateMachine, { provide: PrismaService, useValue: prisma }],
    }).compile();
    scheduler = mod.get(OrdersScheduler);
    await resetDb(prisma);
    // FK 预检裁定：Order.userId 与 ProductSku.productId 均为真 FK
    await prisma.user.create({ data: { id: 'user-x', email: 'sc@b.com', passwordHash: 'h', name: 'SC' } });
    await prisma.category.create({ data: { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0 } });
    await prisma.product.create({
      data: {
        id: 'p1', categoryId: 'c1', status: 'ON_SALE',
        nameI18n: { zh: 'x', en: 'x' }, descriptionI18n: { zh: 'x', en: 'x' },
        skus: { create: [{ id: 'sku-1', specName: 'a', price: 10, stock: 5, skuCode: 'S-1' }] },
      },
    });
  });
  afterAll(() => prisma.$disconnect());

  it('超时取消：过期 PENDING_PAYMENT → CANCELLED + 回滚库存；未过期不动', async () => {
    await prisma.order.deleteMany({});
    const expired = await prisma.order.create({
      data: {
        orderNo: 'GM-EXP-1', userId: 'user-x', addressSnapshot: {}, totalAmount: 10,
        status: 'PENDING_PAYMENT', cancelDeadline: new Date(Date.now() - 60_000),
        items: { create: [{ skuId: 'sku-1', productId: 'p1', productNameSnapshot: 'x', skuSpecSnapshot: 'a', priceSnapshot: 10, quantity: 2 }] },
      },
    });
    await prisma.productSku.update({ where: { id: 'sku-1' }, data: { stock: 3 } }); // 模拟下单已扣
    const alive = await prisma.order.create({
      data: {
        orderNo: 'GM-ALIVE-1', userId: 'user-x', addressSnapshot: {}, totalAmount: 10,
        status: 'PENDING_PAYMENT', cancelDeadline: new Date(Date.now() + 3_600_000),
      },
    });

    await scheduler.tick();

    const e = await prisma.order.findUniqueOrThrow({ where: { id: expired.id } });
    expect(e.status).toBe('CANCELLED');
    expect((await prisma.productSku.findUniqueOrThrow({ where: { id: 'sku-1' } })).stock).toBe(5); // 回滚
    expect((await prisma.order.findUniqueOrThrow({ where: { id: alive.id } })).status).toBe('PENDING_PAYMENT');
    const h = await prisma.orderStatusHistory.findFirst({ where: { orderId: expired.id }, orderBy: { createdAt: 'desc' } });
    expect(h).toMatchObject({ toStatus: 'CANCELLED', operator: 'SYSTEM', note: 'timeout' });
  });

  it('SKU 被硬删的过期单仍能取消（前进性，不卡死）', async () => {
    await prisma.order.deleteMany({});
    await prisma.productSku.deleteMany({});
    const orphan = await prisma.order.create({
      data: {
        orderNo: 'GM-ORPHAN-1', userId: 'user-x', addressSnapshot: {}, totalAmount: 10,
        status: 'PENDING_PAYMENT', cancelDeadline: new Date(Date.now() - 60_000),
        items: { create: [{ skuId: 'sku-gone', productId: 'p1', productNameSnapshot: 'x', skuSpecSnapshot: 'a', priceSnapshot: 10, quantity: 1 }] },
      },
    });

    await scheduler.tick(); // 不应抛

    expect((await prisma.order.findUniqueOrThrow({ where: { id: orphan.id } })).status).toBe('CANCELLED');
  });

  it('发货 7 天自动完成；6 天不动', async () => {
    await prisma.order.deleteMany({});
    const old = await prisma.order.create({
      data: {
        orderNo: 'GM-OLD-1', userId: 'user-x', addressSnapshot: {}, totalAmount: 10,
        status: 'SHIPPED', shippedAt: new Date(Date.now() - 8 * 24 * 3600_000),
      },
    });
    const fresh = await prisma.order.create({
      data: {
        orderNo: 'GM-NEW-1', userId: 'user-x', addressSnapshot: {}, totalAmount: 10,
        status: 'SHIPPED', shippedAt: new Date(Date.now() - 6 * 24 * 3600_000),
      },
    });

    await scheduler.tick();

    expect((await prisma.order.findUniqueOrThrow({ where: { id: old.id } })).status).toBe('COMPLETED');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: fresh.id } })).status).toBe('SHIPPED');
    const h = await prisma.orderStatusHistory.findFirst({ where: { orderId: old.id }, orderBy: { createdAt: 'desc' } });
    expect(h).toMatchObject({ toStatus: 'COMPLETED', operator: 'SYSTEM', note: 'auto completed' });
  });
});
