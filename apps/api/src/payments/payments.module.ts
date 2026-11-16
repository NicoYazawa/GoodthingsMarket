import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { PAYMENT_ADAPTERS } from './payment-provider.registry.js';
import { PaymentProviderRegistry } from './payment-provider.registry.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { PaymentSettlementService } from './payment-settlement.service.js';

@Module({
  imports: [OrdersModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PaymentSettlementService,
    PaymentProviderRegistry,
    // 真实渠道 adapter 在 T3/T4 注册；未配置渠道时创建支付返回 503 PAYMENT_NOT_CONFIGURED
    { provide: PAYMENT_ADAPTERS, useValue: [] },
  ],
})
export class PaymentsModule {}
