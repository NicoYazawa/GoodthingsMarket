import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorCodes, ORDER_TRANSITIONS, type OrderStatus } from '@gm/shared';
import { OrderStateMachine } from '../src/orders/order-state-machine.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient, Order } from '../src/generated/prisma/client.js';

describe('OrderStateMachine', () => {
  const prisma: PrismaClient = createTestPrisma();
  let sm: OrderStateMachine;

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      providers: [OrderStateMachine, { provide: PrismaService, useValue: prisma }],
    }).compile();
    sm = mod.get(OrderStateMachine);
    await resetDb(prisma);
    // 预检裁定：Order.userId 是真 FK，必须先建 user 行
    await prisma.user.create({ data: { id: 'user-x', email: 'sm@b.com', passwordHash: 'h', name: 'SM' } });
  });
  afterAll(() => prisma.$disconnect());

  async function makeOrder(status: OrderStatus): Promise<Order> {
    return prisma.order.create({
      data: {
        orderNo: `GM-TEST-${Math.random().toString(36).slice(2, 10)}`,
        userId: 'user-x',
        addressSnapshot: {},
        totalAmount: 100,
        status,
      },
    });
  }

  it('白名单与 spec §6 一致', () => {
    expect(ORDER_TRANSITIONS.PENDING_PAYMENT).toEqual(['PAID', 'CANCELLED']);
    expect(ORDER_TRANSITIONS.PAID).toEqual(['SHIPPED']);
    expect(ORDER_TRANSITIONS.SHIPPED).toEqual(['COMPLETED']);
    expect(ORDER_TRANSITIONS.COMPLETED).toEqual([]);
    expect(ORDER_TRANSITIONS.CANCELLED).toEqual([]);
    expect(ORDER_TRANSITIONS.REFUNDING).toEqual([]);
    expect(ORDER_TRANSITIONS.REFUNDED).toEqual([]);
  });

  it('合法迁移：写 history + 盖时间戳', async () => {
    const o = await makeOrder('PENDING_PAYMENT');
    const paid = await prisma.$transaction((tx) => sm.transition(tx, o, 'PAID', 'SYSTEM', 'payment callback'));
    expect(paid.status).toBe('PAID');
    expect(paid.paidAt).toBeInstanceOf(Date);

    const shipped = await prisma.$transaction((tx) =>
      sm.transition(tx, { ...paid, status: 'PAID' }, 'SHIPPED', 'ADMIN', 'SF123'),
    );
    expect(shipped.status).toBe('SHIPPED');
    expect(shipped.shippedAt).toBeInstanceOf(Date);

    const done = await prisma.$transaction((tx) =>
      sm.transition(tx, { ...shipped, status: 'SHIPPED' }, 'COMPLETED', 'USER'),
    );
    expect(done.completedAt).toBeInstanceOf(Date);

    const history = await prisma.orderStatusHistory.findMany({ where: { orderId: o.id }, orderBy: { createdAt: 'asc' } });
    expect(history.map((h) => [h.fromStatus, h.toStatus])).toEqual([
      ['PENDING_PAYMENT', 'PAID'],
      ['PAID', 'SHIPPED'],
      ['SHIPPED', 'COMPLETED'],
    ]);
    expect(history.map((h) => h.operator)).toEqual(['SYSTEM', 'ADMIN', 'USER']);
  });

  it('条件原子更新：陈旧快照的并发迁移只有一次成功', async () => {
    const o = await makeOrder('PENDING_PAYMENT');
    // 两个并发方都拿到同一份 PENDING_PAYMENT 快照
    const stale = { id: o.id, status: 'PENDING_PAYMENT' as const };
    const first = await prisma.$transaction((tx) => sm.transition(tx, stale, 'CANCELLED', 'USER'));
    expect(first.status).toBe('CANCELLED');
    // 第二次仍拿陈旧快照判定（白名单可通过），但条件更新必须拒绝
    await expect(
      prisma.$transaction((tx) => sm.transition(tx, stale, 'CANCELLED', 'USER')),
    ).rejects.toMatchObject({ response: { code: ErrorCodes.ORDER_ILLEGAL_TRANSITION } });
    // history 只有一行（赢家写的）
    expect(await prisma.orderStatusHistory.count({ where: { orderId: o.id } })).toBe(1);
  });

  it('取消迁移回传订单；非法迁移 409 且不写 history', async () => {
    const o = await makeOrder('PENDING_PAYMENT');
    const cancelled = await prisma.$transaction((tx) => sm.transition(tx, o, 'CANCELLED', 'USER'));
    expect(cancelled.status).toBe('CANCELLED');

    for (const [from, to] of [
      ['PENDING_PAYMENT', 'SHIPPED'],
      ['PENDING_PAYMENT', 'COMPLETED'],
      ['PAID', 'CANCELLED'],
      ['PAID', 'COMPLETED'],
      ['CANCELLED', 'PAID'],
      ['COMPLETED', 'SHIPPED'],
    ] as Array<[OrderStatus, OrderStatus]>) {
      const order = await makeOrder(from);
      await expect(prisma.$transaction((tx) => sm.transition(tx, order, to, 'USER'))).rejects.toMatchObject({
        response: { code: ErrorCodes.ORDER_ILLEGAL_TRANSITION },
      });
      expect(await prisma.orderStatusHistory.count({ where: { orderId: order.id } })).toBe(0);
    }
  });
});
