import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ErrorCodes, type PaymentProviderName } from '@gm/shared';
import type { PaymentProviderAdapter } from './payment-provider.interface.js';

/** 渠道 adapter 列表的注入 token；测试可用 overrideProvider 注入 fake。 */
export const PAYMENT_ADAPTERS = Symbol('PAYMENT_ADAPTERS');

@Injectable()
export class PaymentProviderRegistry {
  private readonly byName: Map<PaymentProviderName, PaymentProviderAdapter>;

  constructor(@Inject(PAYMENT_ADAPTERS) adapters: PaymentProviderAdapter[]) {
    this.byName = new Map(adapters.map((adapter) => [adapter.name, adapter]));
  }

  get(provider: PaymentProviderName): PaymentProviderAdapter {
    const adapter = this.byName.get(provider);
    if (!adapter) {
      throw new ServiceUnavailableException({
        code: ErrorCodes.PAYMENT_NOT_CONFIGURED,
        message: `Provider ${provider} not configured`,
      });
    }
    return adapter;
  }

  has(provider: PaymentProviderName): boolean {
    return this.byName.has(provider);
  }
}
