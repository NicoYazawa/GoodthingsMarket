import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useCategories, useProducts } from '../../api/catalog.js';
import { ProductCard } from '../../components/catalog/ProductCard.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';

export function HomePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const lang = i18n.language === 'zh-CN' ? 'zh' : 'en';
  const categories = useCategories();
  const hot = useProducts({ page: 1, limit: 8, sort: 'newest' });

  return (
    <div className="space-y-12">
      {/* 1. Hero */}
      <section className="relative overflow-hidden rounded-box bg-brand-soft px-10 py-16">
        <div className="relative z-10 max-w-xl">
          <p className="mb-3 text-xs font-semibold tracking-[0.18em] text-brand">{t('home.heroKicker')}</p>
          <h1 className="text-4xl font-extrabold text-brand-deep">{t('home.heroTitle')}</h1>
          <p className="mt-4 text-sm text-ink-2">{t('home.heroSub')}</p>
          <Button className="mt-6" onClick={() => navigate('/products')}>
            {t('home.heroCta')}
          </Button>
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute -top-16 -right-10 h-72 w-72 rounded-full bg-accent-soft blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-20 right-24 h-56 w-56 rounded-full bg-white/60 blur-2xl"
        />
      </section>

      {/* 2. 分类行 */}
      <nav aria-label={t('home.categoriesLabel')}>
        {categories.isPending ? (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        ) : categories.isError ? (
          <EmptyState
            title={t('common.retry')}
            action={<Button onClick={() => void categories.refetch()}>{t('common.retry')}</Button>}
          />
        ) : (
          <div className="flex flex-wrap justify-center gap-6">
            {categories.data?.map((category) => (
              <Link
                key={category.id}
                to={`/products?categoryId=${encodeURIComponent(category.id)}`}
                className="group flex w-24 flex-col items-center gap-2 text-center"
              >
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-card text-2xl shadow-[var(--shadow-sm)] transition-colors group-hover:bg-brand-soft">
                  {category.nameI18n.zh.slice(0, 1)}
                </span>
                <span className="text-sm font-medium text-ink">{category.nameI18n[lang]}</span>
                <span className="text-xs text-ink-3">{category.nameI18n[lang === 'zh' ? 'en' : 'zh']}</span>
              </Link>
            ))}
          </div>
        )}
      </nav>

      {/* 3. 今日热销 */}
      <section aria-labelledby="home-hot-title">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <h2 id="home-hot-title" className="text-2xl font-bold text-ink">
              {t('home.sectionHot')}
            </h2>
            <p className="text-xs tracking-[0.16em] text-ink-3">{t('home.sectionHotSub')}</p>
          </div>
          <Link to="/products" className="text-sm font-medium text-brand hover:underline">
            {t('home.viewAll')} →
          </Link>        </div>
        {hot.isPending ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : hot.isError ? (
          <EmptyState
            title={t('common.retry')}
            description={t('home.loadFailed')}
            action={<Button onClick={() => void hot.refetch()}>{t('common.retry')}</Button>}
          />
        ) : hot.data && hot.data.items.length > 0 ? (
          <div className="grid grid-cols-2 gap-5 md:grid-cols-3 lg:grid-cols-4">
            {hot.data.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <EmptyState title={t('common.empty')} description={t('home.emptyDesc')} />
        )}
      </section>

      {/* 4. AI 导购横幅（里程碑 6 开放） */}
      <section className="flex flex-col items-center justify-between gap-6 rounded-box bg-brand px-10 py-10 text-white md:flex-row">
        <div>
          <h2 className="text-xl font-bold">✦ {t('home.bannerAiTitle')}</h2>
          <p className="mt-2 max-w-xl text-sm text-white/75">{t('home.bannerAiSub')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {[t('home.bannerAiChip1'), t('home.bannerAiChip2')].map((chip) => (
              <span key={chip} className="rounded-pill border border-white/25 px-3 py-1 text-xs text-white/85">
                {chip}
              </span>
            ))}
          </div>
        </div>
        <Button variant="secondary" className="border-white/40 text-white hover:border-white hover:text-white" onClick={() => toast.show(t('nav.aiSoon'))}>
          {t('home.bannerAiCta')}
        </Button>
      </section>
    </div>
  );
}
