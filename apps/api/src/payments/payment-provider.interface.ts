import type { PaymentProviderName } from '@gm/shared';

export interface PaymentCreateContext {
  /** 我们的 Payment.id（作为 out_trade_no / metadata.paymentId） */
  paymentId: string;
  orderId: string;
  orderNo: string;
  /** 元 */
  amount: number;
  subject: string;
}

export interface PaymentCreateResult {
  payUrl: string;
}

export interface RawCallbackRequest {
  headers: Record<string, string | string[] | undefined>;
  rawBody?: Buffer;
  body: unknown;
}

export interface VerifiedPaymentCallback {
  /** 我们的 Payment.id（out_trade_no / metadata.paymentId） */
  paymentId: string;
  /** 渠道流水号 */
  externalTradeNo: string;
  /** 元 */
  amount: number;
  success: boolean;
  /** 回调原文（存档到 Payment.callbackRaw） */
  raw: unknown;
}

/** 渠道防腐接口：业务层只依赖它，不直接 import 渠道 SDK。 */
export interface PaymentProviderAdapter {
  readonly name: PaymentProviderName;
  create(ctx: PaymentCreateContext): Promise<PaymentCreateResult>;
  /** 验签 + 解析；非法载荷抛 400 PAYMENT_CALLBACK_INVALID。 */
  verifyCallback(req: RawCallbackRequest): Promise<VerifiedPaymentCallback>;
}
