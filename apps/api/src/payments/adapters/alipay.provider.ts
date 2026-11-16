import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ErrorCodes } from '@gm/shared';
import { alipaySignContent, formatAlipayTimestamp, signRsa2, verifyRsa2 } from '../alipay-signature.js';
import type {
  PaymentCreateContext,
  PaymentCreateResult,
  PaymentProviderAdapter,
  RawCallbackRequest,
  VerifiedPaymentCallback,
} from '../payment-provider.interface.js';

const SUCCESS_TRADE_STATUSES = new Set(['TRADE_SUCCESS', 'TRADE_FINISHED']);

@Injectable()
export class AlipayProvider implements PaymentProviderAdapter {
  readonly name = 'ALIPAY';
  private readonly appId = process.env.ALIPAY_APP_ID;
  private readonly privateKey = process.env.ALIPAY_PRIVATE_KEY;
  private readonly alipayPublicKey = process.env.ALIPAY_PUBLIC_KEY;
  private readonly gateway = process.env.ALIPAY_GATEWAY ?? 'https://openapi-sandbox.dl.alipaydev.com/gateway.do';
  private readonly appUrl = process.env.APP_PUBLIC_URL ?? 'http://localhost:5173';

  async create(ctx: PaymentCreateContext): Promise<PaymentCreateResult> {
    if (!this.appId || !this.privateKey || !this.alipayPublicKey) {
      throw new ServiceUnavailableException({ code: ErrorCodes.PAYMENT_NOT_CONFIGURED, message: 'Alipay env missing' });
    }
    const params: Record<string, string> = {
      app_id: this.appId,
      method: 'alipay.trade.page.pay',
      format: 'JSON',
      charset: 'utf-8',
      sign_type: 'RSA2',
      timestamp: formatAlipayTimestamp(),
      version: '1.0',
      return_url: `${this.appUrl}/orders/${ctx.orderId}?paid=1`,
      notify_url:
        process.env.ALIPAY_NOTIFY_URL ??
        `${process.env.API_PUBLIC_URL ?? 'http://localhost:3000'}/api/payments/alipay/notify`,
      biz_content: JSON.stringify({
        out_trade_no: ctx.paymentId,
        product_code: 'FAST_INSTANT_TRADE_PAY',
        total_amount: ctx.amount.toFixed(2),
        subject: ctx.subject,
      }),
    };
    params.sign = signRsa2(alipaySignContent(params), this.privateKey);
    return { payUrl: `${this.gateway}?${new URLSearchParams(params).toString()}` };
  }

  async verifyCallback(req: RawCallbackRequest): Promise<VerifiedPaymentCallback> {
    if (!this.alipayPublicKey || !this.appId) {
      throw new ServiceUnavailableException({ code: ErrorCodes.PAYMENT_NOT_CONFIGURED, message: 'Alipay env missing' });
    }
    const body = (req.body ?? {}) as Record<string, string>;
    const signature = body.sign;
    if (!signature || !verifyRsa2(alipaySignContent(body), signature, this.alipayPublicKey)) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_CALLBACK_INVALID, message: 'Invalid Alipay signature' });
    }
    if (body.app_id !== this.appId) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_CALLBACK_INVALID, message: 'Mismatched app_id' });
    }
    if (!SUCCESS_TRADE_STATUSES.has(body.trade_status)) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_CALLBACK_INVALID, message: `Unhandled trade_status ${body.trade_status}` });
    }
    const amount = Number(body.total_amount);
    if (!Number.isFinite(amount) || !body.out_trade_no || !body.trade_no) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_CALLBACK_INVALID, message: 'Malformed Alipay notify' });
    }
    return { paymentId: body.out_trade_no, externalTradeNo: body.trade_no, amount, success: true, raw: body };
  }
}
