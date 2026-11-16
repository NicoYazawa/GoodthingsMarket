import type { OrderListQuery } from '@gm/shared';

/** 全部 queryKey 收口：mutation 之后按这些前缀做 setQueryData / invalidateQueries。 */
export const queryKeys = {
  cart: ['cart'] as const,
  addresses: ['addresses'] as const,
  ordersRoot: ['orders'] as const,
  orders: (params: OrderListQuery) => ['orders', params] as const,
  order: (id: string) => ['order', id] as const,
  user: ['user'] as const,
};
