import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ORDER_STATUSES, type OrderStatus } from '@gm/shared';
import { useOrders } from '../../api/orders.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Pagination } from '../../components/ui/Pagination.js';
import { Price } from '../../components/ui/Price.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { formatDateTime } from '../../lib/format.js';
import { OrderStatusBadge } from './OrderStatusBadge.js';

const LIMIT = 10;

const TABS: { status: OrderStatus | null; labelKey: string }[] = [
  { status: null, labelKey: 'orders.tabAll' },
  { status: 'PENDING_PAYMENT', labelKey: 'orders.tabPendingPayment' },
  { status: 'PAID', labelKey: 'orders.tabPaid' },
  { status: 'SHIPPED', labelKey: 'orders.tabShipped' },
  { status: 'COMPLETED', labelKey: 'orders.tabCompleted' },
  { status: 'CANCELLED', labelKey: 'orders.tabCancelled' },
];

function parseStatus(raw: string | null): OrderStatus | undefined {
  return raw !== null && (ORDER_STATUSES as readonly string[]).includes(raw) ? (raw as OrderStatus) : undefined;
}

function parsePage(raw: string | null): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : 1;
}

export function OrdersPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const status = parseStatus(params.get('status'));
  const page = parsePage(params.get('page'));
  const orders = useOrders({ page, limit: LIMIT, ...(status ? { status } : {}) });

  function updateParams(patch: { status?: OrderStatus | null; page?: string }): void {
    const next = new URLSearchParams(params);
    if ('status' in patch) {
      if (patch.status) next.set('status', patch.status);
      else next.delete('status');
      next.delete('page'); // 切 tab 回第一页
    }
    if (patch.page) next.set('page', patch.page);
    setParams(next);
  }

  const total = orders.data?.total ?? 0;
  const items = orders.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-ink">{t('orders.title')}</h1>
        <p className="text-sm text-ink-3">{t('orders.sub')}</p>
      </div>

      <div role="tablist" aria-label={t('orders.tabsLabel')} className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const active = status === (tab.status ?? undefined);
          return (
            <button
              key={tab.labelKey}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => updateParams({ status: tab.status })}
              className={`rounded-pill px-4 py-1.5 text-sm transition-colors ${
                active ? 'bg-brand text-white' : 'border border-line text-ink-2 hover:text-ink'
              }`}
            >
              {t(tab.labelKey)}
            </button>
          );
        })}
      </div>

      {orders.isPending ? (
        <div className="flex justify-center py-20">
          <Spinner />
        </div>
      ) : orders.isError ? (
        <EmptyState
          title={t('orders.loadFailed')}
          action={<Button onClick={() => void orders.refetch()}>{t('common.retry')}</Button>}
        />
      ) : (
        <div className="space-y-6">
          {items.length === 0 ? (
            <EmptyState title={t('orders.empty')} description={t('orders.emptySub')} />
          ) : (
            <ul className="space-y-4">
              {items.map((order) => (
                <li key={order.id} className="rounded-box border border-line bg-card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft pb-3">
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <span className="text-ink-3">
                        {t('orders.orderNo')}: <b className="num text-ink">{order.orderNo}</b>
                      </span>
                      <span className="text-xs text-ink-3">
                        {t('orders.createdAt')}: {formatDateTime(order.createdAt, i18n.language)}
                      </span>
                    </div>
                    <OrderStatusBadge status={order.status} />
                  </div>

                  <div className="mt-3 space-y-2">
                    {order.items.map((item) => (
                      <div key={item.id} className="flex items-center gap-3 text-sm">
                        <span className="h-12 w-10 shrink-0 overflow-hidden rounded-card bg-line-soft">
                          {item.imageUrlSnapshot ? (
                            <img
                              src={item.imageUrlSnapshot}
                              alt={item.productNameSnapshot}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="flex h-full items-center justify-center text-lg" aria-hidden>
                              🛍️
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="line-clamp-1 font-medium text-ink">{item.productNameSnapshot}</span>
                          <span className="block text-xs text-ink-3">
                            {item.skuSpecSnapshot} × {item.quantity}
                          </span>
                        </span>
                        <Price value={item.priceSnapshot * item.quantity} />
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-3 text-sm">
                    <span className="text-ink-3">
                      {t('orders.itemsCount', { count: order.items.reduce((sum, item) => sum + item.quantity, 0) })}
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="text-ink-2">{t('orders.total')}</span>
                      <Price value={order.totalAmount} />
                      <Link to={`/orders/${order.id}`} className="font-medium text-brand hover:underline">
                        {t('orders.detail')}
                      </Link>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {/* 分页独立于结果渲染：越界 page / 取消后列表缩短时仍可返回 */}
          {total > 0 && (
            <Pagination
              page={page}
              totalPages={Math.ceil(total / LIMIT)}
              onChange={(nextPage) => updateParams({ page: String(nextPage) })}
            />
          )}
        </div>
      )}
    </div>
  );
}
