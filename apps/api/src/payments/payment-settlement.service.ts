import { BadRequestException, Injectable } from '@nestjs/common';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrderStateMachine } from '../orders/order-state-machine.js';
import type { VerifiedPaymentCallback } from './payment-provider.interface.js';

/**
 * 验签后的统一结算：
 * - 金额必须与库内 Payment.amount 精确一致（不信任回调载荷）；
 * - `updateMany({ where: { id, status: 'PENDING' } })` 条件更新保证并发/重复回调只落账一次；
 * - 成功后驱动订单 PENDING_PAYMENT → PAID（operator=SYSTEM）。
 *   若订单已被超时取消/已支付，只记录 Payment 成功、不做非法迁移（真实环境应走退款，二期）。
 */
@Injectable()
export class PaymentSettlementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: OrderStateMachine,
  ) {}

  async applyCallback(callback: VerifiedPaymentCallback): Promise<void> {
    const payment = await this.prisma.payment.findUnique({ where: { id: callback.paymentId } });
    if (!payment) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_NOT_FOUND, message: 'Payment not found' });
    }
    if (payment.status === 'SUCCESS') return; // 幂等：重复回调直接视为已处理
    if (Math.abs(Number(payment.amount) - callback.amount) > 0.001) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_AMOUNT_MISMATCH, message: 'Amount mismatch' });
    }

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: {
          status: callback.success ? 'SUCCESS' : 'FAILED',
          externalTradeNo: callback.externalTradeNo,
          callbackRaw: callback.raw as object,
          ...(callback.success ? { paidAt: new Date() } : {}),
        },
      });
      if (updated.count !== 1 || !callback.success) return;
      const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId } });
      if (order.status === 'PENDING_PAYMENT') {
        await this.stateMachine.transition(tx, order, 'PAID', 'SYSTEM', `paid via ${payment.provider} ${callback.externalTradeNo}`);
      }
    });
  }
}
