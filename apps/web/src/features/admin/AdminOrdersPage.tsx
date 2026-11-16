import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { AdminOrderListItem, OrderStatus } from '@gm/shared';
import { useAdminOrders } from '../../api/admin.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Pagination } from '../../components/ui/Pagination.js';
import { Price } from '../../components/ui/Price.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { formatDateTime } from '../../lib/format.js';
import { OrderStatusBadge } from '../orders/OrderStatusBadge.js';

const LIMIT = 10;
type StatusFilter = OrderStatus | null;

const STATUS_TABS: { value: StatusFilter; labelKey: string }[] = [
  { value: null, labelKey: 'orders.tabAll' },
  { value: 'PENDING_PAYMENT', labelKey: 'orders.tabPendingPayment' },
  { value: 'PAID', labelKey: 'orders.tabPaid' },
  { value: 'SHIPPED', labelKey: 'orders.tabShipped' },
  { value: 'COMPLETED', labelKey: 'orders.tabCompleted' },
  { value: 'CANCELLED', labelKey: 'orders.tabCancelled' },
];

function parseStatus(raw: string | null): StatusFilter {
  return raw === 'PENDING_PAYMENT' || raw === 'PAID' || raw === 'SHIPPED' || raw === 'COMPLETED' || raw === 'CANCELLED'
    ? raw
    : null;
}

function parsePage(raw: string | null): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : 1;
}

export function AdminOrdersPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const status = parseStatus(params.get('status'));
  const orderNo = params.get('orderNo') ?? '';
  const page = parsePage(params.get('page'));
  const [searchInput, setSearchInput] = useState(orderNo);
  useEffect(() => setSearchInput(orderNo), [orderNo]);

  const orders = useAdminOrders({
    page,
    limit: LIMIT,
    ...(status ? { status } : {}),
    ...(orderNo ? { orderNo } : {}),
  });
  const total = orders.data?.total ?? 0;

  function updateParams(patch: { status?: StatusFilter; orderNo?: string | null; page?: string }) {
    const next = new URLSearchParams(params);
    if ('status' in patch) {
      if (patch.status) next.set('status', patch.status);
      else next.delete('status');
      next.delete('page');
    }
    if ('orderNo' in patch) {
      if (patch.orderNo) next.set('orderNo', patch.orderNo);
      else next.delete('orderNo');
      next.delete('page');
    }
    if (patch.page) next.set('page', patch.page);
    setParams(next);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-ink">{t('admin.ordersTitle')}</h1>
        <p className="text-sm text-ink-3">{t('admin.ordersSub')}</p>
      </div>

      <div role="tablist" aria-label={t('admin.ordersTitle')} className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => {
          const active = status === tab.value;
          return (
            <button
              key={tab.labelKey}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => updateParams({ status: tab.value })}
              className={`rounded-pill px-4 py-1.5 text-sm ${
                active ? 'bg-brand text-white' : 'border border-line text-ink-2 hover:text-ink'
              }`}
            >
              {t(tab.labelKey)}
            </button>
          );
        })}
      </div>

      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          updateParams({ orderNo: searchInput.trim() === '' ? null : searchInput.trim() });
        }}
      >
        <input
          aria-label={t('admin.orderNoSearch')}
          placeholder={t('admin.orderNoSearch')}
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          className="h-10 w-64 rounded-card border border-line bg-card px-3 text-sm"
        />
        <Button type="submit" size="sm" variant="secondary">
          {t('common.search')}
        </Button>
      </form>

      {orders.isPending ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : orders.isError ? (
        <EmptyState title={t('admin.loadFailed')} action={<Button onClick={() => void orders.refetch()}>{t('common.retry')}</Button>} />
      ) : total === 0 ? (
        <EmptyState title={t('admin.emptyOrders')} />
      ) : (
        <>
          <ul className="space-y-3">
            {(orders.data?.items ?? []).map((order: AdminOrderListItem) => (
              <li key={order.id} className="flex flex-wrap items-center gap-4 rounded-box border border-line bg-card p-4">
                <div className="min-w-0 flex-1">
                  <p className="num font-medium text-ink">{order.orderNo}</p>
                  <p className="text-xs text-ink-3">
                    {order.user.name} · {order.user.email}
                  </p>
                </div>
                <OrderStatusBadge status={order.status} />
                <Price value={order.totalAmount} />
                <span className="text-xs text-ink-3">{formatDateTime(order.createdAt, i18n.language)}</span>
                <Link to={`/admin/orders/${order.id}`} className="text-sm text-brand">
                  {t('admin.viewDetail')}
                </Link>
              </li>
            ))}
          </ul>
          <Pagination
            page={page}
            totalPages={Math.ceil(total / LIMIT)}
            onChange={(nextPage) => updateParams({ page: String(nextPage) })}
          />
          {status && (
            <Badge tone="blue">
              {t('admin.filteredBy')}: {t(STATUS_TABS.find((tab) => tab.value === status)?.labelKey ?? 'orders.tabAll')}
            </Badge>
          )}
        </>
      )}
    </div>
  );
}
