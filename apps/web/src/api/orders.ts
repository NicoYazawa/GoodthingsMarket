import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Query } from '@tanstack/react-query';
import type { CreateOrderInput, OrderDetail, OrderListItem, OrderListQuery } from '@gm/shared';
import { apiFetchAuthed } from './client.js';
import { queryKeys } from './query-keys.js';

/** 我的订单列表（page/limit/status 过滤）。 */
export function useOrders(params: OrderListQuery) {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page));
  qs.set('limit', String(params.limit));
  if (params.status) qs.set('status', params.status);
  return useQuery({
    queryKey: queryKeys.orders(params),
    queryFn: () =>
      apiFetchAuthed<{ items: OrderListItem[]; total: number; page: number; limit: number }>(
        `/orders?${qs.toString()}`,
      ),
    staleTime: 30_000,
  });
}

/** 订单详情（含条目快照与状态时间线）。refetchInterval 供支付返回后轮询使用。 */
export function useOrder(
  id: string,
  options?: { refetchInterval?: number | false | ((query: Query<OrderDetail>) => number | false) },
) {
  return useQuery({
    queryKey: queryKeys.order(id),
    queryFn: () => apiFetchAuthed<OrderDetail>(`/orders/${id}`),
    enabled: id.length > 0,
    staleTime: 30_000,
    refetchInterval: options?.refetchInterval,
  });
}

/** 取消 / 确认收货共用：POST 返回最新 OrderDetail → 写回详情缓存并失效列表。 */
function useOrderAction(action: 'cancel' | 'confirm-receipt') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetchAuthed<OrderDetail>(`/orders/${id}/${action}`, { method: 'POST' }),
    onSuccess: (order) => {
      queryClient.setQueryData(queryKeys.order(order.id), order);
      void queryClient.invalidateQueries({ queryKey: queryKeys.ordersRoot });
    },
  });
}

export function useCancelOrder() {
  return useOrderAction('cancel');
}

export function useConfirmReceipt() {
  return useOrderAction('confirm-receipt');
}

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
