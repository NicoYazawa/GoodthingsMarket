import { z } from 'zod';

export const PAYMENT_PROVIDERS = ['ALIPAY', 'STRIPE'] as const;
export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_STATUSES = ['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'] as const;
export type PaymentStatusName = (typeof PAYMENT_STATUSES)[number];

export const createPaymentSchema = z.object({
  provider: z.enum(PAYMENT_PROVIDERS),
});
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;

/** 创建支付结果：前端拿 payUrl 跳转托管收银台/支付宝网关。 */
export interface CreatePaymentResult {
  paymentId: string;
  provider: PaymentProviderName;
  payUrl: string;
}

export interface PaymentPublic {
  id: string;
  orderId: string;
  provider: PaymentProviderName;
  amount: number;
  status: PaymentStatusName;
  externalTradeNo: string | null;
  createdAt: string;
  paidAt: string | null;
}
