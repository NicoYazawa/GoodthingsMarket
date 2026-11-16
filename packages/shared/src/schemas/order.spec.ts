import { describe, expect, it } from 'vitest';
import { adminOrderListQuerySchema, shipOrderSchema, type OrderDetail } from './order.js';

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

  it('OrderDetail 类型包含物流字段（编译期契约）', () => {
    const detail = { trackingNo: null, carrier: null } as Partial<OrderDetail>;
    expect(detail.trackingNo).toBeNull();
    expect(detail.carrier).toBeNull();
  });
});
