import { describe, expect, it } from 'vitest';
import { maskEmail, sanitizeAnalyticsQuery, sanitizePaymentCallback, toSafeAddressSnapshot } from '../src/common/pii.js';

describe('PII 最小化', () => {
  it('地址快照只保留展示字段', () => {
    const snapshot = toSafeAddressSnapshot({
      id: 'addr-1',
      userId: 'user-1',
      receiverName: '张三',
      phone: '13800138000',
      province: '浙江省',
      city: '杭州市',
      district: '西湖区',
      detail: '文一西路 100 号',
      isDefault: true,
      createdAt: new Date(),
    });
    expect(snapshot).not.toHaveProperty('id');
    expect(snapshot).not.toHaveProperty('userId');
    expect(snapshot).not.toHaveProperty('createdAt');
    expect(snapshot.receiverName).toBe('张三');
    expect(snapshot.phone).toBe('13800138000');
  });

  it('搜索词中的邮箱/手机号/身份证打码', () => {
    const sanitized = sanitizeAnalyticsQuery('联系 a@b.com 或 13800138000 身份证 110101199001011234');
    expect(sanitized).toContain('[email]');
    expect(sanitized).toContain('[phone]');
    expect(sanitized).toContain('[id]');
    expect(sanitized).not.toContain('a@b.com');
    expect(sanitized).not.toContain('13800138000');
  });

  it('支付回调只保留对账字段', () => {
    const sanitized = sanitizePaymentCallback({
      id: 'evt-1',
      type: 'checkout.session.completed',
      created: 1700000000,
      customer_email: 'buyer@example.com',
      customer_details: { address: { line1: 'secret street' } },
      data: { object: { id: 'cs-1', amount_total: 39900, currency: 'cny', payment_status: 'paid' } },
    });
    expect(sanitized).toEqual({
      eventId: 'evt-1',
      eventType: 'checkout.session.completed',
      tradeNo: 'cs-1',
      amount: '39900',
      currency: 'cny',
      status: 'paid',
      created: '1700000000',
    });
    expect(JSON.stringify(sanitized)).not.toContain('buyer@example.com');
    expect(JSON.stringify(sanitized)).not.toContain('secret street');
  });

  it('管理端邮箱部分掩码', () => {
    expect(maskEmail('buyer@example.com')).toBe('b***@example.com');
  });
});
