import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAdminOrders, useAdminProducts } from '../../api/admin.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Spinner } from '../../components/ui/Spinner.js';

/** 经营概览：只展示真实计数与入口（趋势图归 M6）。 */
export function AdminOverviewPage() {
  const { t } = useTranslation();
  const products = useAdminProducts({ page: 1, limit: 1, sort: 'newest' });
  const orders = useAdminOrders({ page: 1, limit: 1 });
  const pendingShip = useAdminOrders({ page: 1, limit: 1, status: 'PAID' });

  if (products.isPending || orders.isPending || pendingShip.isPending) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (products.isError || orders.isError || pendingShip.isError) {
    return (
      <EmptyState
        title={t('admin.overviewLoadFailed')}
        action={(
          <Button
            onClick={() => {
              void products.refetch();
              void orders.refetch();
              void pendingShip.refetch();
            }}
          >
            {t('common.retry')}
          </Button>
        )}
      />
    );
  }

  const cards = [
    { label: t('admin.productCount'), value: products.data?.total ?? 0, to: '/admin/products' },
    { label: t('admin.orderCount'), value: orders.data?.total ?? 0, to: '/admin/orders' },
    { label: t('admin.pendingShipCount'), value: pendingShip.data?.total ?? 0, to: '/admin/orders?status=PAID' },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">{t('admin.overviewTitle')}</h1>
      <p className="text-sm text-ink-3">{t('admin.overviewSub')}</p>
      <div className="grid gap-4 md:grid-cols-3">
        {cards.map((card) => (
          <Link
            key={card.label}
            to={card.to}
            className="rounded-box border border-line bg-card p-5 transition-shadow hover:shadow-[var(--shadow-md)]"
          >
            <p className="text-sm text-ink-2">{card.label}</p>
            <p className="num mt-2 text-3xl font-extrabold text-brand">{card.value}</p>
          </Link>
        ))}
      </div>
      <div className="rounded-box border border-line bg-card p-5 text-sm text-ink-2">
        <p>{t('admin.analyticsHint')}</p>
      </div>
    </div>
  );
}
