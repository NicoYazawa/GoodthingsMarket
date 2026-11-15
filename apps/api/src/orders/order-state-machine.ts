import { ConflictException, Injectable } from '@nestjs/common';
import { ErrorCodes, ORDER_TRANSITIONS, type OrderStatus } from '@gm/shared';
import type { Order, OrderOperator, Prisma } from '../generated/prisma/client.js';

type Tx = Prisma.TransactionClient;

@Injectable()
export class OrderStateMachine {
  /** 状态迁移单点：白名单校验 + 时间戳 + StatusHistory。事务内调用（传入 tx）。 */
  async transition(
    tx: Tx,
    order: Pick<Order, 'id' | 'status'>,
    to: OrderStatus,
    operator: OrderOperator,
    note?: string,
  ): Promise<Order> {
    if (!ORDER_TRANSITIONS[order.status].includes(to)) {
      throw new ConflictException({
        code: ErrorCodes.ORDER_ILLEGAL_TRANSITION,
        message: `Cannot transition from ${order.status} to ${to}`,
      });
    }
    const now = new Date();
    const data: Prisma.OrderUpdateManyMutationInput = { status: to };
    if (to === 'PAID') data.paidAt = now;
    if (to === 'SHIPPED') data.shippedAt = now;
    if (to === 'COMPLETED') data.completedAt = now;
    // 条件原子更新：状态必须仍是判定时的 fromStatus，并发双击只有一个赢家
    const res = await tx.order.updateMany({
      where: { id: order.id, status: order.status },
      data,
    });
    if (res.count !== 1) {
      throw new ConflictException({
        code: ErrorCodes.ORDER_ILLEGAL_TRANSITION,
        message: `Cannot transition from ${order.status} to ${to} (concurrent change)`,
      });
    }
    await tx.orderStatusHistory.create({
      data: { orderId: order.id, fromStatus: order.status, toStatus: to, operator, note },
    });
    return tx.order.findUniqueOrThrow({ where: { id: order.id } });
  }
}
