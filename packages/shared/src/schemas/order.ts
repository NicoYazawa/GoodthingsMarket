import { z } from 'zod';

export const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PAID',
  'SHIPPED',
  'COMPLETED',
  'CANCELLED',
  'REFUNDING',
  'REFUNDED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** spec §6 白名单：非法迁移抛 ORDER_ILLEGAL_TRANSITION。REFUNDING/REFUNDED 二期，出边为空。 */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: ['PAID', 'CANCELLED'],
  PAID: ['SHIPPED'],
  SHIPPED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  REFUNDING: [],
  REFUNDED: [],
};

export const createOrderSchema = z.object({
  addressId: z.string().min(1),
  items: z
    .array(z.object({ skuId: z.string().min(1), quantity: z.number().int().min(1).max(99) }))
    .min(1)
    .max(50),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export interface OrderItemPublic {
  id: string;
  skuId: string;
  productId: string;
  productNameSnapshot: string;
  skuSpecSnapshot: string;
  priceSnapshot: number;
  quantity: number;
  imageUrlSnapshot: string | null;
}

export interface OrderHistoryPublic {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  operator: 'USER' | 'ADMIN' | 'SYSTEM';
  note: string | null;
  createdAt: string;
}

export interface OrderDetail {
  id: string;
  orderNo: string;
  status: OrderStatus;
  totalAmount: number;
  addressSnapshot: unknown;
  createdAt: string;
  paidAt: string | null;
  shippedAt: string | null;
  completedAt: string | null;
  cancelDeadline: string | null;
  items: OrderItemPublic[];
  history: OrderHistoryPublic[];
}

export interface OrderListItem {
  id: string;
  orderNo: string;
  status: OrderStatus;
  totalAmount: number;
  createdAt: string;
  items: OrderItemPublic[];
}

export const orderListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(ORDER_STATUSES).optional(),
});
export type OrderListQuery = z.infer<typeof orderListQuerySchema>;
