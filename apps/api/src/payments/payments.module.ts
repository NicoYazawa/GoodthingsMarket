import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { PAYMENT_ADAPTERS, PaymentProviderRegistry } from './payment-provider.registry.js';
import type { PaymentProviderAdapter } from './payment-provider.interface.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PaymentSettlementService } from './payment-settlement.service.js';
import { StripeProvider } from './adapters/stripe.provider.js';

/** 只注册 env 已配置的渠道；未配置渠道创建支付会返回 503 PAYMENT_NOT_CONFIGURED。 */
function configuredAdapters(): PaymentProviderAdapter[] {
  const adapters: PaymentProviderAdapter[] = [];
  if (process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET) {
    adapters.push(new StripeProvider());
  }
  return adapters;
}

@Module({
  imports: [OrdersModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PaymentSettlementService,
    PaymentProviderRegistry,
    { provide: PAYMENT_ADAPTERS, useFactory: configuredAdapters },
  ],
})
export class PaymentsModule {}
