import type { PaymentPublic } from '@gm/shared';
import type { Payment } from '../generated/prisma/client.js';

export function toPaymentPublic(payment: Payment): PaymentPublic {
  return {
    id: payment.id,
    orderId: payment.orderId,
    provider: payment.provider,
    amount: Number(payment.amount),
    status: payment.status,
    externalTradeNo: payment.externalTradeNo,
    createdAt: payment.createdAt.toISOString(),
    paidAt: payment.paidAt?.toISOString() ?? null,
  };
}
