import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminListQuery,
  AdminOrderListItem,
  AdminProductListItem,
  AdminOrderDetail,
  AdminOrderListQuery,
  CreateCategoryInput,
  CreateProductInput,
  UpdateProductInput,
  ProductPublic,
  ShipOrderInput,
  UpdateCategoryInput,
} from '@gm/shared';
import { apiFetchAuthed } from './client.js';
import { queryKeys } from './query-keys.js';

// ---------- 订单 ----------

export function useAdminOrders(params: AdminOrderListQuery) {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page));
  qs.set('limit', String(params.limit));
  if (params.status) qs.set('status', params.status);
  if (params.orderNo) qs.set('orderNo', params.orderNo);
  return useQuery({
    queryKey: queryKeys.adminOrders(params),
    queryFn: () =>
      apiFetchAuthed<{ items: AdminOrderListItem[]; total: number; page: number; limit: number }>(`/admin/orders?${qs.toString()}`),
    staleTime: 30_000,
  });
}

export function useAdminOrder(id: string) {
  return useQuery({
    queryKey: queryKeys.adminOrder(id),
    queryFn: () => apiFetchAuthed<AdminOrderDetail>(`/admin/orders/${id}`),
    enabled: id.length > 0,
    staleTime: 30_000,
  });
}

export function useShipOrder(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ShipOrderInput) =>
      apiFetchAuthed<AdminOrderDetail>(`/admin/orders/${id}/ship`, { method: 'POST', json: input }),
    onSuccess: (detail) => {
      queryClient.setQueryData(queryKeys.adminOrder(id), detail);
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminOrdersRoot });
    },
  });
}

// ---------- 商品 ----------

export function useAdminProducts(params: AdminListQuery) {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page));
  qs.set('limit', String(params.limit));
  qs.set('sort', params.sort);
  if (params.status) qs.set('status', params.status);
  if (params.search) qs.set('search', params.search);
  return useQuery({
    queryKey: queryKeys.adminProducts(params),
    queryFn: () =>
      apiFetchAuthed<{ items: AdminProductListItem[]; total: number; page: number; limit: number }>(`/admin/products?${qs.toString()}`),
    staleTime: 30_000,
  });
}

export function useAdminProduct(id: string) {
  return useQuery({
    queryKey: queryKeys.adminProduct(id),
    queryFn: () => apiFetchAuthed<ProductPublic>(`/admin/products/${id}`),
    enabled: id.length > 0,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
}

export function useSetProductStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ON_SALE' | 'OFF_SALE' }) =>
      apiFetchAuthed<Record<string, unknown>>(`/admin/products/${id}/${status === 'ON_SALE' ? 'on-sale' : 'off-sale'}`, {
        method: 'POST',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminProductsRoot });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['product'] });
    },
  });
}

export function useSaveProduct(mode: 'create' | 'edit', id?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProductInput | UpdateProductInput) =>
      mode === 'create'
        ? apiFetchAuthed<Record<string, unknown>>('/admin/products', { method: 'POST', json: input })
        : apiFetchAuthed<Record<string, unknown>>(`/admin/products/${id ?? ''}`, { method: 'PATCH', json: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.adminProductsRoot });
      if (id) void queryClient.invalidateQueries({ queryKey: queryKeys.adminProduct(id) });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['product'] });
    },
  });
}

// ---------- 分类 ----------

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCategoryInput) =>
      apiFetchAuthed<unknown>('/admin/categories', { method: 'POST', json: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCategoryInput }) =>
      apiFetchAuthed<unknown>(`/admin/categories/${id}`, { method: 'PATCH', json: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetchAuthed<void>(`/admin/categories/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.categories }),
  });
}

