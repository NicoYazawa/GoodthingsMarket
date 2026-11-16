import { describe, expect, it } from 'vitest';
import { createPaymentSchema, PAYMENT_PROVIDERS, PAYMENT_STATUSES } from './payment.js';

describe('payment schema', () => {
  it('渠道与状态枚举与 Prisma 一致', () => {
    expect(PAYMENT_PROVIDERS).toEqual(['ALIPAY', 'STRIPE']);
    expect(PAYMENT_STATUSES).toEqual(['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED']);
  });

  it('createPaymentSchema 只接受合法渠道', () => {
    expect(createPaymentSchema.parse({ provider: 'ALIPAY' })).toEqual({ provider: 'ALIPAY' });
    expect(createPaymentSchema.parse({ provider: 'STRIPE' })).toEqual({ provider: 'STRIPE' });
    expect(() => createPaymentSchema.parse({ provider: 'PAYPAL' })).toThrow();
  });
});
