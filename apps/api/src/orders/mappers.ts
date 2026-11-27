import type { AdminOrderDetail, AdminOrderListItem, OrderDetail, OrderHistoryPublic, OrderItemPublic, OrderListItem } from '@gm/shared';
import { toUserPublic } from '../auth/auth.facade.js';
import { maskEmail } from '../common/pii.js';
import type { Order, OrderItem, OrderStatusHistory, User } from '../generated/prisma/client.js';

export function toItemPublic(i: OrderItem): OrderItemPublic {
  return {
    id: i.id,
    skuId: i.skuId,
    productId: i.productId,
    productNameSnapshot: i.productNameSnapshot,
    skuSpecSnapshot: i.skuSpecSnapshot,
    priceSnapshot: Number(i.priceSnapshot),
    quantity: i.quantity,
    imageUrlSnapshot: i.imageUrlSnapshot,
  };
}

export function toHistoryPublic(h: OrderStatusHistory): OrderHistoryPublic {
  return {
    id: h.id,
    fromStatus: h.fromStatus,
    toStatus: h.toStatus,
    operator: h.operator,
    note: h.note,
    createdAt: h.createdAt.toISOString(),
  };
}

export type OrderFull = Order & { items: OrderItem[]; history: OrderStatusHistory[] };
export type OrderFullWithUser = OrderFull & { user: User };

/** 管理端列表条目：在买家列表条目上补充买家信息。 */
export function toAdminOrderListItem(o: OrderFullWithUser): AdminOrderListItem {
  return {
    ...toOrderListItem(o),
    user: { id: o.user.id, name: o.user.name, email: maskEmail(o.user.email) },
  };
}

/** 管理端详情：订单详情 + 买家公开信息。 */
export function toAdminOrderDetail(o: OrderFullWithUser): AdminOrderDetail {
  return { order: toOrderDetail(o), user: { ...toUserPublic(o.user), email: maskEmail(o.user.email) } };
}

export function toOrderDetail(o: OrderFull): OrderDetail {
  return {
    id: o.id,
    orderNo: o.orderNo,
    status: o.status,
    totalAmount: Number(o.totalAmount),
    addressSnapshot: o.addressSnapshot,
    createdAt: o.createdAt.toISOString(),
    paidAt: o.paidAt?.toISOString() ?? null,
    shippedAt: o.shippedAt?.toISOString() ?? null,
    completedAt: o.completedAt?.toISOString() ?? null,
    cancelDeadline: o.cancelDeadline?.toISOString() ?? null,
    trackingNo: o.trackingNo,
    carrier: o.carrier,
    items: o.items.map(toItemPublic),
    history: [...o.history].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map(toHistoryPublic),
  };
}

export function toOrderListItem(o: OrderFull): OrderListItem {
  return {
    id: o.id,
    orderNo: o.orderNo,
    status: o.status,
    totalAmount: Number(o.totalAmount),
    createdAt: o.createdAt.toISOString(),
    items: o.items.map(toItemPublic),
  };
}
