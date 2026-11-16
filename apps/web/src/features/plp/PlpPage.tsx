import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { CategoryNode, ProductListQuery } from '@gm/shared';
import { useCategories, useProducts } from '../../api/catalog.js';
import { ProductCard } from '../../components/catalog/ProductCard.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Input } from '../../components/ui/Input.js';
import { Pagination } from '../../components/ui/Pagination.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { FilterSidebar } from './FilterSidebar.js';
import { SearchTabs, type PlpTab } from './SearchTabs.js';
import { SortBar, type SortKey } from './SortBar.js';
import { trackEvent } from '../../lib/track.js';

const LIMIT = 12;
const SORTS: readonly SortKey[] = ['newest', 'price_asc', 'price_desc'];

function parseSort(raw: string | null): SortKey {
  return raw !== null && (SORTS as readonly string[]).includes(raw) ? (raw as SortKey) : 'newest';
}

function parsePage(raw: string | null): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : 1;
}

function parsePrice(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

function findCategory(nodes: CategoryNode[] | undefined, id: string): CategoryNode | undefined {
  for (const node of nodes ?? []) {
    if (node.id === id) return node;
    const child = findCategory(node.children, id);
    if (child) return child;
  }
  return undefined;
}

export function PlpPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const trackedSearchRef = useRef<string | null>(null);
  const [tab, setTab] = useState<PlpTab>('standard');
  const lang = i18n.language === 'zh-CN' ? 'zh' : 'en';

  const q = params.get('q') ?? '';
  const categoryId = params.get('categoryId');
  const sort = parseSort(params.get('sort'));
  const page = parsePage(params.get('page'));
  const minPrice = parsePrice(params.get('minPrice'));
  const maxPrice = parsePrice(params.get('maxPrice'));

  const categories = useCategories();
  // URL 里手写的非法价格区间（min>max）不进请求，避免后端 400 反复重试
  const priceRangeValid = minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice;
  const query: ProductListQuery = {
    page,
    limit: LIMIT,
    sort,
    search: q === '' ? undefined : q,
    categoryId: categoryId ?? undefined,
    minPrice: priceRangeValid ? minPrice : undefined,
    maxPrice: priceRangeValid ? maxPrice : undefined,
  };
  const products = useProducts(query);

  const [qInput, setQInput] = useState(q);
  useEffect(() => setQInput(q), [q]);

  const title = categoryId ? (findCategory(categories.data, categoryId)?.nameI18n[lang] ?? t('plp.allProducts')) : t('plp.allProducts');
  const total = products.data?.total ?? 0;
  // 搜索埋点：同一 query 只上报一次（含结果数，供看板「需求缺口」）
  useEffect(() => {
    if (!q || !products.data || trackedSearchRef.current === q) return;
    trackedSearchRef.current = q;
    trackEvent({ type: 'SEARCH', source: 'STANDARD', query: q, metadata: { resultCount: products.data.total } });
  }, [q, products.data]);


  function updateParams(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    // 除翻页外的任何筛选变化都回到第 1 页
    if (!('page' in patch)) next.delete('page');
    setParams(next);
  }

  return (
    <div className="space-y-6">
      <nav aria-label={t('plp.breadcrumb')} className="flex items-center gap-2 text-sm text-ink-3">
        <Link to="/" className="hover:text-ink">
          {t('plp.breadcrumbHome')}
        </Link>
        <span aria-hidden>/</span>
        <span className="text-ink">{title}</span>
      </nav>

      <div className="flex flex-col gap-8 md:flex-row">
        <FilterSidebar
          categories={categories.data}
          categoriesLoading={categories.isPending}
          selectedCategoryId={categoryId}
          onSelectCategory={(id) => updateParams({ categoryId: id })}
          minPrice={minPrice}
          maxPrice={maxPrice}
          onApplyPrice={(min, max) =>
            updateParams({ minPrice: min === undefined ? null : String(min), maxPrice: max === undefined ? null : String(max) })
          }
        />

        <div className="min-w-0 flex-1 space-y-4">
          <div className="flex items-end justify-between gap-4">
            <h1 className="text-2xl font-bold text-ink">{title}</h1>
            <span className="shrink-0 text-sm text-ink-3">{t('plp.total', { count: total })}</span>
          </div>

          <SearchTabs value={tab} onChange={setTab} />

          {tab === 'ai' ? (
            <div role="tabpanel" className="rounded-box bg-brand-soft px-8 py-12 text-center">
              <h2 className="text-lg font-bold text-brand">✦ {t('plp.tabAi')}</h2>
              <p className="mt-2 text-sm text-ink-2">{t('plp.aiPlaceholder')}</p>
              <Link to="/assistant" className="mt-4 inline-block rounded-pill bg-brand px-5 py-2 text-sm font-semibold text-white">
                {t('plp.aiEntry')}
              </Link>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {[t('home.bannerAiChip1'), t('home.bannerAiChip2')].map((chip) => (
                  <span key={chip} className="rounded-pill border border-brand/20 px-3 py-1 text-xs text-brand">
                    {chip}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div role="tabpanel" className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <form
                  className="flex items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    updateParams({ q: qInput.trim() === '' ? null : qInput.trim() });
                  }}
                >
                  <Input
                    aria-label={t('common.search')}
                    placeholder={t('plp.searchPlaceholder')}
                    value={qInput}
                    onChange={(event) => setQInput(event.target.value)}
                    className="w-56"
                  />
                  <Button type="submit" size="sm" variant="secondary">
                    {t('common.search')}
                  </Button>
                </form>
                <SortBar value={sort} onChange={(value) => updateParams({ sort: value })} />
              </div>

              {products.isPending ? (
                <div className="flex justify-center py-20">
                  <Spinner />
                </div>
              ) : products.isError ? (
                <EmptyState
                  title={t('common.retry')}
                  description={t('plp.loadFailed')}
                  action={<Button onClick={() => void products.refetch()}>{t('common.retry')}</Button>}
                />
              ) : (
                <div className="space-y-6">
                  {products.data && products.data.items.length > 0 ? (
                    <div className="grid grid-cols-2 gap-5 md:grid-cols-3">
                      {products.data.items.map((product) => (
                        <ProductCard key={product.id} product={product} />
                      ))}
                    </div>
                  ) : (
                    <EmptyState title={t('plp.empty')} description={t('plp.emptyDesc')} />
                  )}
                  {/* 分页独立于结果渲染：URL 里越界 page（如 ?page=999）仍可通过分页返回 */}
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
          )}
        </div>
      </div>
    </div>
  );
}
