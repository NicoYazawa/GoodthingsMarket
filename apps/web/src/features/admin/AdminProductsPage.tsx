import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { AdminListQuery, AdminProductListItem } from '@gm/shared';
import { ApiError } from '../../api/client.js';
import { useAdminProducts, useSetProductStatus } from '../../api/admin.js';
import { Badge } from '../../components/ui/Badge.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Pagination } from '../../components/ui/Pagination.js';
import { Price } from '../../components/ui/Price.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';
import { errorMessage } from '../../i18n/errors.js';

const LIMIT = 10;
type ProductStatus = 'DRAFT' | 'ON_SALE' | 'OFF_SALE';

const STATUS_TABS: { value: ProductStatus | null; labelKey: string }[] = [
  { value: null, labelKey: 'admin.statusAll' },
  { value: 'ON_SALE', labelKey: 'admin.statusOnSale' },
  { value: 'OFF_SALE', labelKey: 'admin.statusOffSale' },
  { value: 'DRAFT', labelKey: 'admin.statusDraft' },
];

const STATUS_TONES: Record<ProductStatus, 'green' | 'gray' | 'amber'> = {
  ON_SALE: 'green',
  OFF_SALE: 'gray',
  DRAFT: 'amber',
};

function parseStatus(raw: string | null): ProductStatus | null {
  return raw === 'ON_SALE' || raw === 'OFF_SALE' || raw === 'DRAFT' ? raw : null;
}

function parsePage(raw: string | null): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : 1;
}

export function AdminProductsPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const status = parseStatus(params.get('status'));
  const search = params.get('search') ?? '';
  const page = parsePage(params.get('page'));
  const [searchInput, setSearchInput] = useState(search);
  useEffect(() => setSearchInput(search), [search]);

  const query: AdminListQuery = {
    page,
    limit: LIMIT,
    sort: 'newest',
    ...(status ? { status } : {}),
    ...(search ? { search } : {}),
  };
  const products = useAdminProducts(query);
  const setProductStatus = useSetProductStatus();
  const total = products.data?.total ?? 0;

  function updateParams(patch: { status?: ProductStatus | null; search?: string | null; page?: string }) {
    const next = new URLSearchParams(params);
    if ('status' in patch) {
      if (patch.status) next.set('status', patch.status);
      else next.delete('status');
      next.delete('page');
    }
    if ('search' in patch) {
      if (patch.search) next.set('search', patch.search);
      else next.delete('search');
      next.delete('page');
    }
    if (patch.page) next.set('page', patch.page);
    setParams(next);
  }

  function toggleStatus(product: AdminProductListItem) {
    const next = product.status === 'ON_SALE' ? 'OFF_SALE' : 'ON_SALE';
    setProductStatus.mutate(
      { id: product.id, status: next },
      {
        onSuccess: () => toast.show(t('admin.statusChanged')),
        onError: (error) => {
          const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
          toast.show(errorMessage(i18n.language, code), 'danger');
        },
      },
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t('admin.productsTitle')}</h1>
          <p className="text-sm text-ink-3">{t('admin.productsSub')}</p>
        </div>
        <Link
          to="/admin/products/new"
          className="rounded-pill bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-strong"
        >
          + {t('admin.newProduct')}
        </Link>
      </div>

      <div role="tablist" aria-label={t('admin.productStatus')} className="flex flex-wrap gap-2">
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
          updateParams({ search: searchInput.trim() === '' ? null : searchInput.trim() });
        }}
      >
        <input
          aria-label={t('admin.searchPlaceholder')}
          placeholder={t('admin.searchPlaceholder')}
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          className="h-10 w-64 rounded-card border border-line bg-card px-3 text-sm"
        />
        <Button type="submit" size="sm" variant="secondary">
          {t('common.search')}
        </Button>
      </form>

      {products.isPending ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : products.isError ? (
        <EmptyState
          title={t('admin.loadFailed')}
          action={<Button onClick={() => void products.refetch()}>{t('common.retry')}</Button>}
        />
      ) : total === 0 ? (
        <EmptyState title={t('admin.emptyProducts')} />
      ) : (
        <>
          <ul className="space-y-3">
            {(products.data?.items ?? []).map((product) => (
              <li key={product.id} className="flex flex-wrap items-center gap-4 rounded-box border border-line bg-card p-4">
                <span className="h-16 w-14 shrink-0 overflow-hidden rounded-card bg-line-soft">
                  {product.images[0] ? (
                    <img src={product.images[0].url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full items-center justify-center text-xl" aria-hidden>
                      🛍️
                    </span>
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1 font-medium text-ink">{product.nameI18n[i18n.language === 'zh-CN' ? 'zh' : 'en']}</p>
                  <p className="text-xs text-ink-3">
                    {t('admin.skuCount')}: {product.skus.length} · {t('admin.stockTotal')}:{' '}
                    {product.skus.reduce((sum, sku) => sum + sku.stock, 0)}
                  </p>
                </div>
                <Badge tone={STATUS_TONES[product.status]}>{t(`admin.status${product.status === 'ON_SALE' ? 'OnSale' : product.status === 'OFF_SALE' ? 'OffSale' : 'Draft'}`)}</Badge>
                <Price value={product.minPrice} />
                <div className="flex items-center gap-3 text-sm">
                  <button type="button" className="text-brand" onClick={() => toggleStatus(product)}>
                    {product.status === 'ON_SALE' ? t('admin.offSale') : t('admin.onSale')}
                  </button>
                  <Link to={`/admin/products/${product.id}`} className="text-ink-2 hover:text-ink">
                    {t('admin.edit')}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          <Pagination
            page={page}
            totalPages={Math.ceil(total / LIMIT)}
            onChange={(nextPage) => updateParams({ page: String(nextPage) })}
          />
        </>
      )}
    </div>
  );
}
