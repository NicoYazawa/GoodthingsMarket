import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAnalytics } from '../../api/analytics.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { CategoryDonut, ChannelBars, FunnelBars, KpiCard, RegistrationLine, TrendChart } from '../../components/analytics/AnalyticsCharts.js';

function parseDays(raw: string | null): 7 | 30 {
  return raw === '30' ? 30 : 7;
}

export function AdminAnalyticsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const days = parseDays(params.get('days'));
  const analytics = useAnalytics(days);

  function setDays(next: 7 | 30) {
    const nextParams = new URLSearchParams(params);
    if (next === 30) nextParams.set('days', '30');
    else nextParams.delete('days');
    setParams(nextParams);
  }

  if (analytics.isPending) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (analytics.isError || !analytics.data) {
    return (
      <EmptyState
        title={t('analytics.loadFailed')}
        action={<Button onClick={() => void analytics.refetch()}>{t('common.retry')}</Button>}
      />
    );
  }

  const data = analytics.data;
  const kpis = data.kpis;
  const pct = (today: number, yesterday: number) => {
    if (yesterday === 0) return '—';
    const delta = Math.round(((today - yesterday) / yesterday) * 1000) / 10;
    return `${delta > 0 ? '+' : ''}${delta}%`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t('analytics.title')}</h1>
          <p className="text-sm text-ink-3">{t('analytics.sub')}</p>
        </div>
        <div className="flex gap-2">
          {([7, 30] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setDays(option)}
              className={`rounded-pill px-4 py-1.5 text-sm ${
                days === option ? 'bg-brand text-white' : 'border border-line text-ink-2'
              }`}
            >
              {option === 7 ? t('analytics.range7') : t('analytics.range30')}
            </button>
          ))}
        </div>
      </div>

      <section aria-label={t('analytics.kpi')} className="grid gap-3 md:grid-cols-5">
        <KpiCard label={t('analytics.gmvToday')} value={String(kpis.gmvToday)} hint={pct(kpis.gmvToday, kpis.gmvYesterday)} />
        <KpiCard label={t('analytics.ordersToday')} value={String(kpis.ordersToday)} hint={pct(kpis.ordersToday, kpis.ordersYesterday)} />
        <KpiCard
          label={t('analytics.conversion')}
          value={`${kpis.paidConversionToday}%`}
          hint={pct(kpis.paidConversionToday, kpis.paidConversionYesterday)}
        />
        <KpiCard label={t('analytics.usersTotal')} value={String(kpis.totalUsers)} />
        <KpiCard label={t('analytics.aiQueries')} value={String(kpis.aiQueriesToday)} hint={pct(kpis.aiQueriesToday, kpis.aiQueriesYesterday)} />
      </section>

      <section className="rounded-box border border-line bg-card p-5">
        <h2 className="text-sm font-semibold text-ink">{t('analytics.salesTrend')}</h2>
        <TrendChart data={data.trend} />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{t('analytics.categorySales')}</h2>
          <CategoryDonut data={data.categorySales} />
        </section>
        <section className="rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{t('analytics.paymentChannels')}</h2>
          <ChannelBars data={data.paymentChannels} />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{t('analytics.searchVsAi')}</h2>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-ink-3">{t('analytics.standardQueries')}</dt>
              <dd className="num text-lg font-semibold text-ink">{data.search.standardCount}</dd>
            </div>
            <div>
              <dt className="text-ink-3">{t('analytics.aiQueriesLabel')}</dt>
              <dd className="num text-lg font-semibold text-ink">{data.search.aiCount}</dd>
            </div>
            <div>
              <dt className="text-ink-3">{t('analytics.standardClicks')}</dt>
              <dd className="num text-lg font-semibold text-ink">{data.search.standardClicks}</dd>
            </div>
            <div>
              <dt className="text-ink-3">{t('analytics.aiClicks')}</dt>
              <dd className="num text-lg font-semibold text-ink">{data.search.aiClicks}</dd>
            </div>
          </dl>
          <h3 className="mt-4 text-xs font-semibold text-ink-2">{t('analytics.topQueries')}</h3>
          <ul className="mt-2 space-y-1 text-sm text-ink-2">
            {data.search.topQueries.length === 0 && <li className="text-ink-3">—</li>}
            {data.search.topQueries.map((row) => (
              <li key={row.query} className="flex justify-between">
                <span className="truncate">{row.query}</span>
                <span className="num">{row.count}</span>
              </li>
            ))}
          </ul>
          <h3 className="mt-3 text-xs font-semibold text-ink-2">{t('analytics.aiTopProducts')}</h3>
          <ul className="mt-2 space-y-1 text-sm text-ink-2">
            {data.search.aiTopProducts.length === 0 && <li className="text-ink-3">—</li>}
            {data.search.aiTopProducts.slice(0, 5).map((row) => (
              <li key={row.productId} className="flex justify-between">
                <span className="truncate">{row.name}</span>
                <span className="num">{row.value}</span>
              </li>
            ))}
          </ul>          <h3 className="mt-3 text-xs font-semibold text-ink-2">{t('analytics.zeroResultQueries')}</h3>
          <p className="mt-1 text-sm text-ink-3">
            {data.search.zeroResultQueries.length > 0 ? data.search.zeroResultQueries.join('、') : '—'}
          </p>
        </section>

        <section className="rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{t('analytics.products')}</h2>
          <h3 className="mt-3 text-xs font-semibold text-ink-2">{t('analytics.topSold')}</h3>
          <ul className="mt-2 space-y-1 text-sm text-ink-2">
            {data.products.topSold.length === 0 && <li className="text-ink-3">—</li>}
            {data.products.topSold.slice(0, 5).map((row) => (
              <li key={row.productId} className="flex justify-between">
                <span className="truncate">{row.name}</span>
                <span className="num">{row.value}</span>
              </li>
            ))}
          </ul>
          <h3 className="mt-3 text-xs font-semibold text-ink-2">{t('analytics.topViewed')}</h3>
          <ul className="mt-2 space-y-1 text-sm text-ink-2">
            {data.products.topViewed.length === 0 && <li className="text-ink-3">—</li>}
            {data.products.topViewed.slice(0, 5).map((row) => (
              <li key={row.productId} className="flex justify-between">
                <span className="truncate">{row.name}</span>
                <span className="num">{row.value}</span>
              </li>
            ))}
          </ul>          <h3 className="mt-3 text-xs font-semibold text-ink-2">{t('analytics.lowStock')}</h3>
          {data.products.lowStock.length === 0 ? (
            <p className="mt-1 text-sm text-ink-3">—</p>
          ) : (
            <table className="mt-2 w-full text-sm text-ink-2">
              <thead>
                <tr className="text-left text-xs text-ink-3">
                  <th className="py-1">{t('analytics.product')}</th>
                  <th>{t('analytics.spec')}</th>
                  <th className="text-right">{t('analytics.stock')}</th>
                </tr>
              </thead>
              <tbody>
                {data.products.lowStock.slice(0, 5).map((row) => (
                  <tr key={row.skuId}>
                    <td className="truncate py-1">{row.productName}</td>
                    <td>{row.specName}</td>
                    <td className="num text-right text-danger">{row.stock}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-3 text-xs text-ink-3">
            {t('analytics.zeroSales')}: {data.products.zeroSalesCount}
          </p>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{t('analytics.funnel')}</h2>
          <FunnelBars
            data={data.funnel}
            labels={{
              PRODUCT_VIEW: t('analytics.stageView'),
              ADD_TO_CART: t('analytics.stageAddToCart'),
              ORDER_CREATED: t('analytics.stageOrder'),
              PAID: t('analytics.stagePaid'),
            }}
            conversionLabel={t('analytics.conversionRate')}
            lossLabel={t('analytics.lossRate')}
          />
        </section>
        <section className="rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{t('analytics.users')}</h2>
          <RegistrationLine data={data.users.registrations} />
          <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-xs text-ink-3">{t('analytics.newUsers')}</dt>
              <dd className="num font-semibold">{data.users.newVsReturning.newUsers}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">{t('analytics.returningUsers')}</dt>
              <dd className="num font-semibold">{data.users.newVsReturning.returningUsers}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">{t('analytics.repeatRate')}</dt>
              <dd className="num font-semibold">{data.users.repeatRate}%</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-ink-3">
            {t('analytics.avgOrders')}: {data.users.avgOrdersPerUser}
          </p>
        </section>
      </div>
    </div>
  );
}
