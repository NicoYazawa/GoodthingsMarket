import { useQuery } from '@tanstack/react-query';
import type { CategoryNode, ProductListItem, ProductListQuery, ProductPublic } from '@gm/shared';
import { apiFetch } from './client.js';

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<CategoryNode[]>('/categories'),
    staleTime: 5 * 60_000,
  });
}

export interface ProductListResponse {
  items: ProductListItem[];
  total: number;
  page: number;
  limit: number;
}

export function useProducts(params: ProductListQuery) {
  const qs = new URLSearchParams();
  qs.set('page', String(params.page));
  qs.set('limit', String(params.limit));
  if (params.search) qs.set('search', params.search);
  if (params.categoryId) qs.set('categoryId', params.categoryId);
  if (params.minPrice !== undefined) qs.set('minPrice', String(params.minPrice));
  if (params.maxPrice !== undefined) qs.set('maxPrice', String(params.maxPrice));
  qs.set('sort', params.sort);
  return useQuery({
    queryKey: ['products', params],
    queryFn: () => apiFetch<ProductListResponse>(`/products?${qs.toString()}`),
    staleTime: 60_000,
  });
}

export function useProduct(id: string) {
  return useQuery({
    queryKey: ['product', id],
    queryFn: () => apiFetch<ProductPublic>(`/products/${id}`),
    enabled: id.length > 0,
  });
}
