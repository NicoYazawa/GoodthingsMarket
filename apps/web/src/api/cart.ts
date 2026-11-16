import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CartPublic } from '@gm/shared';
import { apiFetchAuthed } from './client.js';
import { queryKeys } from './query-keys.js';
import { useAuth } from '../auth/useAuth.js';

/** 当前用户购物车（游客不请求；登录后 Header 角标与购物车页共用）。 */
export function useCart() {
  const { status } = useAuth();
  return useQuery({
    queryKey: queryKeys.cart,
    queryFn: () => apiFetchAuthed<CartPublic>('/cart'),
    enabled: status === 'authed',
    staleTime: 30_000,
  });
}

/** 角标件数 = 各条目 quantity 之和。 */
export function useCartItemCount(): number {
  const { data } = useCart();
  return data?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
}

export interface UpdateCartItemVars {
  itemId: string;
  quantity: number;
}

/** PATCH 返回整车状态 → 直接写回缓存（合计/角标即时更新）。 */
export function useUpdateCartItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, quantity }: UpdateCartItemVars) =>
      apiFetchAuthed<CartPublic>(`/cart/items/${itemId}`, { method: 'PATCH', json: { quantity } }),
    onSuccess: (cart) => queryClient.setQueryData(queryKeys.cart, cart),
  });
}

/** DELETE 返回 204 → 失效购物车缓存，触发重新拉取。 */
export function useRemoveCartItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) => apiFetchAuthed<void>(`/cart/items/${itemId}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.cart }),
  });
}
