import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CreateOrderInput, OrderDetail } from '@gm/shared';
import { apiFetchAuthed } from './client.js';
import { queryKeys } from './query-keys.js';

/** 下单：服务端校验地址/库存并清理购物车对应条目。成功后同步订单缓存并失效购物车/列表。 */
export function useCreateOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateOrderInput) =>
      apiFetchAuthed<OrderDetail>('/orders', { method: 'POST', json: input }),
    onSuccess: (order) => {
      queryClient.setQueryData(queryKeys.order(order.id), order);
      void queryClient.invalidateQueries({ queryKey: queryKeys.cart });
      void queryClient.invalidateQueries({ queryKey: queryKeys.ordersRoot });
    },
  });
}
