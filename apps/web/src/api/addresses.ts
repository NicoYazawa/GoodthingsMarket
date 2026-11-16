import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AddressPublic, CreateAddressInput, UpdateAddressInput } from '@gm/shared';
import { apiFetchAuthed } from './client.js';
import { queryKeys } from './query-keys.js';

export function useAddresses() {
  return useQuery({
    queryKey: queryKeys.addresses,
    queryFn: () => apiFetchAuthed<AddressPublic[]>('/addresses'),
    staleTime: 30_000,
  });
}

export function useCreateAddress() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAddressInput) =>
      apiFetchAuthed<AddressPublic>('/addresses', { method: 'POST', json: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.addresses }),
  });
}

export function useUpdateAddress() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateAddressInput }) =>
      apiFetchAuthed<AddressPublic>(`/addresses/${id}`, { method: 'PATCH', json: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.addresses }),
  });
}

export function useDeleteAddress() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetchAuthed<void>(`/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.addresses }),
  });
}
