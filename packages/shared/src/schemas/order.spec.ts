import { describe, expect, it } from 'vitest';
import { ORDER_TRANSITIONS, adminOrderListQuerySchema, shipOrderSchema } from './order.js';

describe('admin order schemas', () => {
  it('列表查询：默认 page=1/limit=20，status/orderNo 可选', () => {
    expect(adminOrderListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(adminOrderListQuerySchema.parse({ status: 'PAID', orderNo: 'GM1' })).toMatchObject({
      status: 'PAID',
      orderNo: 'GM1',
    });
    expect(() => adminOrderListQuerySchema.parse({ limit: 100 })).toThrow();
  });

  it('发货：trackingNo 必填、carrier 可选', () => {
    expect(shipOrderSchema.parse({ trackingNo: 'SF123' })).toEqual({ trackingNo: 'SF123' });
    expect(() => shipOrderSchema.parse({ trackingNo: '' })).toThrow();
    expect(() => shipOrderSchema.parse({ trackingNo: 'SF123', carrier: '顺丰' })).not.toThrow();
  });
});

describe('ORDER_TRANSITIONS', () => {
  it('状态迁移表为白名单且精确匹配（状态机唯一事实源）', () => {
    expect(ORDER_TRANSITIONS).toEqual({
      PENDING_PAYMENT: ['PAID', 'CANCELLED'],
      PAID: ['SHIPPED'],
      SHIPPED: ['COMPLETED'],
      COMPLETED: [],
      CANCELLED: [],
      REFUNDING: [],
      REFUNDED: [],
    });
    expect(ORDER_TRANSITIONS.PENDING_PAYMENT).not.toContain('SHIPPED');
    expect(ORDER_TRANSITIONS.PAID).not.toContain('COMPLETED');
  });
});