import type { AdminListQuery, AdminOrderListQuery, OrderListQuery } from '@gm/shared';

/** 全部 queryKey 收口：mutation 之后按这些前缀做 setQueryData / invalidateQueries。 */
export const queryKeys = {
  cart: ['cart'] as const,
  addresses: ['addresses'] as const,
  categories: ['categories'] as const,
  ordersRoot: ['orders'] as const,
  orders: (params: OrderListQuery) => ['orders', params] as const,
  order: (id: string) => ['order', id] as const,
  adminOrdersRoot: ['admin', 'orders'] as const,
  adminOrders: (params: AdminOrderListQuery) => ['admin', 'orders', params] as const,
  adminOrder: (id: string) => ['admin', 'order', id] as const,
  adminProductsRoot: ['admin', 'products'] as const,
  adminProducts: (params: AdminListQuery) => ['admin', 'products', params] as const,
  adminProduct: (id: string) => ['admin', 'product', id] as const,
  user: ['user'] as const,
};
