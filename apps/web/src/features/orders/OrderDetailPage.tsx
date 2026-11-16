import { useRef } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { OrderStatus } from '@gm/shared';
import { ApiError } from '../../api/client.js';
import { useCancelOrder, useConfirmReceipt, useOrder } from '../../api/orders.js';
import { queryKeys } from '../../api/query-keys.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Price } from '../../components/ui/Price.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';
import { errorMessage } from '../../i18n/errors.js';
import { formatDateTime } from '../../lib/format.js';
import { OrderStatusBadge } from './OrderStatusBadge.js';
import { OrderTimeline } from './OrderTimeline.js';
import { parseAddressSnapshot } from './address-snapshot.js';

const SUBTITLE_KEYS: Record<OrderStatus, string> = {
  PENDING_PAYMENT: 'orders.subPendingPayment',
  PAID: 'orders.subPaid',
  SHIPPED: 'orders.subShipped',
  COMPLETED: 'orders.subCompleted',
  CANCELLED: 'orders.subCancelled',
  REFUNDING: 'orders.subPendingPayment',
  REFUNDED: 'orders.subCancelled',
};

export function OrderDetailPage() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const paidReturn = searchParams.get('paid') === '1';
  const toast = useToast();
  const queryClient = useQueryClient();
  // 支付返回后轮询订单状态：仅在 PENDING_PAYMENT 时轮询，最多 2 分钟（防回调不来时无限轮询）
  const pollStartedAt = useRef(Date.now());
  const order = useOrder(id, {
    refetchInterval: (query) =>
      paidReturn &&
      Date.now() - pollStartedAt.current < 120_000 &&
      query.state.data?.status === 'PENDING_PAYMENT'
        ? 3000
        : false,
  });
  const cancel = useCancelOrder();
  const receive = useConfirmReceipt();

  function toastError(error: unknown) {
    const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
    toast.show(errorMessage(i18n.language, code), 'danger');
    // 409（他处已变更）等失败后重新拉取，避免停留在过期状态
    void queryClient.invalidateQueries({ queryKey: queryKeys.order(id) });
  }

  if (order.isPending) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (order.isError || !order.data) {
    return (
      <EmptyState
        title={t('orders.detailLoadFailed')}
        action={<Button onClick={() => void order.refetch()}>{t('common.retry')}</Button>}
      />
    );
  }

  const detail = order.data;
  const address = parseAddressSnapshot(detail.addressSnapshot);

  function handleCancel() {
    if (!window.confirm(t('orders.cancelConfirm'))) return;
    cancel.mutate(detail.id, {
      onSuccess: () => toast.show(t('orders.cancelSuccess')),
      onError: toastError,
    });
  }

  function handleReceive() {
    if (!window.confirm(t('orders.receiveConfirm'))) return;
    receive.mutate(detail.id, {
      onSuccess: () => toast.show(t('orders.receiveSuccess')),
      onError: toastError,
    });
  }

  return (
    <div className="space-y-6">
      <Link to="/orders" className="text-sm text-ink-2 hover:text-ink">
        ← {t('orders.backToList')}
      </Link>

      {paidReturn && detail.status === 'PENDING_PAYMENT' && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-box bg-brand-soft px-4 py-3 text-sm text-brand"
        >
          <span>{t('orders.payConfirming')}</span>
          <button type="button" className="font-semibold underline" onClick={() => void order.refetch()}>
            {t('orders.refreshStatus')}
          </button>
        </div>
      )}
      {paidReturn && detail.status === 'PAID' && (
        <div role="status" className="rounded-box bg-brand-soft px-4 py-3 text-sm text-brand">
          {t('orders.payConfirmed')}
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="num text-xl font-bold text-ink">{detail.orderNo}</h1>
            <OrderStatusBadge status={detail.status} />
          </div>
          <p className="mt-1 text-sm text-ink-3">{t(SUBTITLE_KEYS[detail.status])}</p>
          {detail.status === 'PENDING_PAYMENT' && detail.cancelDeadline && (
            <p className="mt-1 text-xs text-accent-strong">
              {t('orders.deadline', { time: formatDateTime(detail.cancelDeadline, i18n.language) })}
            </p>
          )}
        </div>
        <span className="text-xs text-ink-3">{formatDateTime(detail.createdAt, i18n.language)}</span>
      </div>

      {detail.trackingNo && (
        <section className="rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{t('orders.logistics')}</h2>
          <p className="mt-2 text-sm text-ink-2">
            {detail.carrier ? `${detail.carrier} · ` : ''}
            {detail.trackingNo}
          </p>
        </section>
      )}
      <div className="grid gap-6 md:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {address && (
            <section className="rounded-box border border-line bg-card p-5">
              <h2 className="text-sm font-semibold text-ink">{t('orders.address')}</h2>
              <p className="mt-2 text-sm text-ink">
                {address.receiverName} <span className="num text-ink-2">{address.phone}</span>
              </p>
              <p className="text-sm text-ink-2">
                {address.province}
                {address.city}
                {address.district} {address.detail}
              </p>
            </section>
          )}

          <section className="rounded-box border border-line bg-card p-5">
            <h2 className="text-sm font-semibold text-ink">{t('orders.goods')}</h2>
            <ul className="mt-3 divide-y divide-line-soft">
              {detail.items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-3">
                  <span className="h-16 w-14 shrink-0 overflow-hidden rounded-card bg-line-soft">
                    {item.imageUrlSnapshot ? (
                      <img
                        src={item.imageUrlSnapshot}
                        alt={item.productNameSnapshot}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="flex h-full items-center justify-center text-xl" aria-hidden>
                        🛍️
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-1 text-sm font-medium text-ink">{item.productNameSnapshot}</span>
                    <span className="block text-xs text-ink-3">
                      {item.skuSpecSnapshot} × {item.quantity}
                    </span>
                  </span>
                  <Price value={item.priceSnapshot * item.quantity} />
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-box border border-line bg-card p-5">
            <h2 className="text-sm font-semibold text-ink">{t('orders.timeline')}</h2>
            <div className="mt-3">
              <OrderTimeline history={detail.history} />
            </div>
          </section>
        </div>

        <aside className="h-fit space-y-3 rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{t('orders.amount')}</h2>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-ink-2">{t('orders.goodsAmount')}</dt>
              <dd>
                <Price value={detail.totalAmount} />
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-2">{t('orders.shipping')}</dt>
              <dd className="text-brand">{t('orders.freeShipping')}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
              <dt>{t('orders.payable')}</dt>
              <dd>
                <Price value={detail.totalAmount} />
              </dd>
            </div>
          </dl>

          {detail.status === 'PENDING_PAYMENT' && (
            <div className="mt-3 space-y-2">
              <Button variant="secondary" className="w-full" onClick={() => navigate(`/orders/${detail.id}/pay`)}>
                {t('orders.payNow')}
              </Button>
              <Button variant="secondary" className="w-full" loading={cancel.isPending} onClick={handleCancel}>
                {t('orders.cancel')}
              </Button>
            </div>
          )}
          {detail.status === 'SHIPPED' && (
            <Button className="mt-3 w-full" loading={receive.isPending} onClick={handleReceive}>
              {t('orders.confirmReceipt')}
            </Button>
          )}
        </aside>
      </div>
    </div>
  );
}
