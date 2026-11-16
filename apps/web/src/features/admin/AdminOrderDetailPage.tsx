import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { shipOrderSchema } from '@gm/shared';
import { ApiError } from '../../api/client.js';
import { useAdminOrder, useShipOrder } from '../../api/admin.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Input } from '../../components/ui/Input.js';
import { Price } from '../../components/ui/Price.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';
import { formatDateTime } from '../../lib/format.js';
import { errorMessage } from '../../i18n/errors.js';
import { OrderStatusBadge } from '../orders/OrderStatusBadge.js';
import { OrderTimeline } from '../orders/OrderTimeline.js';
import { parseAddressSnapshot } from '../orders/address-snapshot.js';

export function AdminOrderDetailPage() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const order = useAdminOrder(id);
  const shipOrder = useShipOrder(id);
  const [trackingNo, setTrackingNo] = useState('');
  const [carrier, setCarrier] = useState('');

  function toastError(error: unknown) {
    const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
    toast.show(errorMessage(i18n.language, code), 'danger');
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
        title={t('admin.loadFailed')}
        action={<Button onClick={() => void order.refetch()}>{t('common.retry')}</Button>}
      />
    );
  }

  const detail = order.data.order;
  const buyer = order.data.user;
  const address = parseAddressSnapshot(detail.addressSnapshot);

  function submitShip() {
    const parsed = shipOrderSchema.safeParse({ trackingNo: trackingNo.trim(), ...(carrier.trim() ? { carrier: carrier.trim() } : {}) });
    if (!parsed.success) {
      toast.show(t('admin.shipFormInvalid'), 'danger');
      return;
    }
    shipOrder.mutate(parsed.data, {
      onSuccess: () => {
        toast.show(t('admin.shippedSuccess'));
        setTrackingNo('');
        setCarrier('');
      },
      onError: toastError,
    });
  }

  return (
    <div className="max-w-5xl space-y-5">
      <Link to="/admin/orders" className="text-sm text-ink-2 hover:text-ink">
        ← {t('admin.backToOrders')}
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="num text-xl font-bold text-ink">{detail.orderNo}</h1>
          <p className="text-sm text-ink-3">
            {buyer.name} · {buyer.email}
          </p>
        </div>
        <OrderStatusBadge status={detail.status} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-4">
          <section className="rounded-box border border-line bg-card p-5">
            <h2 className="text-sm font-semibold text-ink">{t('orders.address')}</h2>
            {address ? (
              <p className="mt-2 text-sm text-ink-2">
                {address.receiverName} {address.phone}
                <br />
                {address.province}
                {address.city}
                {address.district}
                {address.detail}
              </p>
            ) : (
              <p className="mt-2 text-sm text-ink-3">{t('admin.addressUnavailable')}</p>
            )}
          </section>

          <section className="rounded-box border border-line bg-card p-5">
            <h2 className="text-sm font-semibold text-ink">{t('orders.goods')}</h2>
            <ul className="mt-3 space-y-1 text-sm text-ink-2">
              {detail.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-3">
                  <span>
                    {item.productNameSnapshot} · {item.skuSpecSnapshot} × {item.quantity}
                  </span>
                  <Price value={item.priceSnapshot} />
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

        <aside className="h-fit space-y-4 rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{t('orders.amount')}</h2>
          <div className="flex justify-between text-sm">
            <span className="text-ink-2">{t('orders.payable')}</span>
            <span className="font-semibold">
              <Price value={detail.totalAmount} />
            </span>
          </div>
          <p className="text-xs text-ink-3">{formatDateTime(detail.createdAt, i18n.language)}</p>

          {detail.trackingNo && (
            <div className="rounded-card bg-line-soft p-3 text-sm">
              <p className="font-semibold text-ink">{t('orders.logistics')}</p>
              <p className="mt-1 text-ink-2">
                {detail.carrier ? `${detail.carrier} · ` : ''}
                {detail.trackingNo}
              </p>
            </div>
          )}

          {detail.status === 'PAID' ? (
            <div className="space-y-2 border-t border-line pt-3">
              <h3 className="text-sm font-semibold text-ink">{t('admin.shipTitle')}</h3>
              <Input label={t('admin.trackingNo')} value={trackingNo} onChange={(event) => setTrackingNo(event.target.value)} />
              <Input label={t('admin.carrier')} value={carrier} onChange={(event) => setCarrier(event.target.value)} />
              <Button className="w-full" loading={shipOrder.isPending} onClick={submitShip}>
                {t('admin.ship')}
              </Button>
            </div>
          ) : (
            <p className="border-t border-line pt-3 text-xs text-ink-3">{t('admin.shipHint')}</p>
          )}
        </aside>
      </div>
    </div>
  );
}
