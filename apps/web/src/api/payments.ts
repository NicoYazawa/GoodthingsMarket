import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CreatePaymentResult, PaymentProviderName } from '@gm/shared';
import { apiFetchAuthed } from './client.js';
import { queryKeys } from './query-keys.js';

/** 创建支付：返回渠道收银台 payUrl，前端负责外部跳转。 */
export function useCreatePayment(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (provider: PaymentProviderName) =>
      apiFetchAuthed<CreatePaymentResult>(`/orders/${orderId}/payments`, { method: 'POST', json: { provider } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.order(orderId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.ordersRoot });
    },
  });
}
