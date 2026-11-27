import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ErrorCodes } from '@gm/shared';
import Stripe from 'stripe';
import type {
  PaymentCreateContext,
  PaymentCreateResult,
  PaymentProviderAdapter,
  RawCallbackRequest,
  VerifiedPaymentCallback,
} from '../payment-provider.interface.js';

function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

@Injectable()
export class StripeProvider implements PaymentProviderAdapter {
  readonly name = 'STRIPE';
  private readonly secretKey = process.env.STRIPE_SECRET_KEY;
  private readonly webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  private readonly appUrl = process.env.APP_PUBLIC_URL ?? 'http://localhost:5173';
  private readonly currency = process.env.STRIPE_CURRENCY ?? 'cny';

  async create(ctx: PaymentCreateContext): Promise<PaymentCreateResult> {
    if (!this.secretKey) {
      throw new ServiceUnavailableException({ code: ErrorCodes.PAYMENT_NOT_CONFIGURED, message: 'STRIPE_SECRET_KEY missing' });
    }
    const stripe = new Stripe(this.secretKey);
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      // 账号级 Managed Payments 默认开启时会强制 line_items 提供 tax_code；本项目不走 Managed Payments，显式关闭
      managed_payments: { enabled: false },
      client_reference_id: ctx.paymentId,
      metadata: { paymentId: ctx.paymentId, orderId: ctx.orderId, orderNo: ctx.orderNo },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: this.currency,
            unit_amount: Math.round(ctx.amount * 100),
            product_data: { name: ctx.subject },
          },
        },
      ],
      success_url: `${this.appUrl}/orders/${ctx.orderId}?paid=1`,
      cancel_url: `${this.appUrl}/orders/${ctx.orderId}/pay`,
    });
    if (!session.url) {
      throw new ServiceUnavailableException({ code: ErrorCodes.PAYMENT_NOT_CONFIGURED, message: 'Stripe session url missing' });
    }
    return { payUrl: session.url };
  }

  async verifyCallback(req: RawCallbackRequest): Promise<VerifiedPaymentCallback | null> {
    if (!this.secretKey || !this.webhookSecret) {
      throw new ServiceUnavailableException({
        code: ErrorCodes.PAYMENT_NOT_CONFIGURED,
        message: 'STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET missing',
      });
    }
    const signature = headerValue(req.headers['stripe-signature']);
    if (!signature || !req.rawBody) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_CALLBACK_INVALID, message: 'Missing Stripe signature/raw body' });
    }
    let event: Stripe.Event;
    try {
      event = new Stripe(this.secretKey).webhooks.constructEvent(
        req.rawBody,
        signature,
        this.webhookSecret,
      );
    } catch {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_CALLBACK_INVALID, message: 'Invalid Stripe signature' });
    }
    // 只处理 Checkout Session 的完成事件；其它事件合法但无需处理 → 200 ack，避免 Stripe 反复重试
    if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') {
      return null;
    }
    const session = event.data.object as Stripe.Checkout.Session;
    // completed 但尚未 paid：异步支付方式会在 async_payment_succeeded 再通知 → 先 ack 不落账
    if (session.payment_status !== 'paid') return null;
    const paymentId = session.metadata?.paymentId;
    if (!paymentId) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_CALLBACK_INVALID, message: 'Missing paymentId metadata' });
    }
    return {
      paymentId,
      externalTradeNo: session.id,
      amount: (session.amount_total ?? 0) / 100,
      success: true,
      raw: event,
    };
  }
}