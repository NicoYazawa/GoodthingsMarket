import { Link, NavLink, Outlet } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/useAuth.js';

const NAV_ITEMS = [
  { to: '/admin', labelKey: 'admin.overview', end: true },
  { to: '/admin/products', labelKey: 'admin.products', end: false },
  { to: '/admin/categories', labelKey: 'admin.categories', end: false },
  { to: '/admin/orders', labelKey: 'admin.orders', end: false },
  { to: '/admin/analytics', labelKey: 'admin.analytics', end: false },
] as const;

export function AdminLayout() {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();

  return (
    <div className="flex min-h-screen bg-bg">
      <aside className="flex w-60 shrink-0 flex-col bg-brand-deep text-white">
        <div className="px-5 py-5">
          <Link to="/admin" className="text-lg font-extrabold tracking-wide">
            {t('common.appName')}
          </Link>
          <p className="mt-1 text-xs text-white/60">{t('admin.title')}</p>
        </div>
        <nav aria-label={t('admin.title')} className="flex-1 space-y-1 px-3">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `block rounded-card px-3 py-2 text-sm transition-colors ${
                  isActive ? 'bg-white/15 font-semibold text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              {t(item.labelKey)}
            </NavLink>
          ))}
          <span className="flex items-center justify-between rounded-card px-3 py-2 text-sm text-white/35">
            {t('admin.analytics')}
            <span className="rounded-pill bg-white/10 px-2 py-0.5 text-[10px]">{t('admin.analyticsSoon')}</span>
          </span>
        </nav>
        <div className="border-t border-white/10 px-5 py-4 text-xs text-white/60">
          <p className="truncate">{user?.name}</p>
          <p className="truncate">{user?.email}</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-line bg-card px-6">
          <span className="text-sm text-ink-3">{t('admin.title')}</span>
          <div className="flex items-center gap-4 text-sm">
            <Link to="/" className="text-ink-2 hover:text-ink">
              {t('admin.backToStorefront')}
            </Link>
            <button type="button" className="text-ink-2 hover:text-ink" onClick={() => void signOut()}>
              {t('admin.logout')}
            </button>
          </div>
        </header>
        <main className="min-w-0 flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
