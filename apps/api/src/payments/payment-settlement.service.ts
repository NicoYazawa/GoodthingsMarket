import { BadRequestException, Injectable } from '@nestjs/common';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrderStateMachine } from '../orders/order-state-machine.js';
import { sanitizePaymentCallback } from '../common/pii.js';
import type { VerifiedPaymentCallback } from './payment-provider.interface.js';

/**
 * 验签后的统一结算：
 * - 金额必须与库内 Payment.amount 精确一致（不信任回调载荷）；
 * - 成功路径用条件更新（PENDING 或 FAILED → SUCCESS），并发/重复回调只落账一次；
 * - 失败回调只把 PENDING 标记 FAILED（不覆盖已成功的支付）；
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
      if (!callback.success) {
        // 失败回调只影响 PENDING；已成功/已失败不重复记账
        await tx.payment.updateMany({
          where: { id: payment.id, status: 'PENDING' },
          data: { status: 'FAILED', callbackRaw: callback.raw as object },
        });
        return;
      }
      // 成功可从 PENDING 或 FAILED 恢复（首次 completed 未付款可能先被标记失败/忽略，随后异步成功回调再落账）
      const updated = await tx.payment.updateMany({
        where: { id: payment.id, status: { in: ['PENDING', 'FAILED'] } },
        data: {
          status: 'SUCCESS',
          externalTradeNo: callback.externalTradeNo,
          callbackRaw: sanitizePaymentCallback(callback.raw) as unknown as object,
          paidAt: new Date(),
        },
      });
      if (updated.count !== 1) return;
      const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId } });
      if (order.status === 'PENDING_PAYMENT') {
        await this.stateMachine.transition(tx, order, 'PAID', 'SYSTEM', `paid via ${payment.provider} ${callback.externalTradeNo}`);
      }
    });
  }
}
