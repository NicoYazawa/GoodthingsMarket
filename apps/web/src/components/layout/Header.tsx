import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/useAuth.js';
import { useCartItemCount } from '../../api/cart.js';
import { useToast } from '../ui/Toast.js';
import { switchLanguage } from '../../i18n/index.js';

export function Header() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, status, signOut } = useAuth();
  const cartCount = useCartItemCount();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 h-[72px] border-b border-line bg-card">
      <div className="mx-auto flex h-full max-w-[1240px] items-center gap-6 px-8">
        <Link to="/" className="shrink-0">
          <span className="font-[family-name:var(--font-display)] text-lg font-extrabold text-brand">
            {t('common.appName')}
          </span>
        </Link>
        <form
          className="flex flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(`/products?q=${encodeURIComponent(q.trim())}`);
          }}
        >
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('common.search')}
            aria-label={t('common.search')}
            className="h-10 w-full rounded-pill border border-line bg-bg px-4 text-sm focus-visible:outline-2 focus-visible:outline-accent"
          />
          <button
            type="button"
            onClick={() => toast.show(t('nav.aiSoon'))}
            className="h-10 shrink-0 rounded-pill border border-accent px-4 text-sm font-semibold text-accent"
          >
            ✦ {t('nav.aiGuide')}
          </button>
        </form>
        <button
          type="button"
          aria-label={t('nav.language')}
          onClick={() => switchLanguage(i18n.language === 'zh-CN' ? 'en-US' : 'zh-CN')}
          className="text-sm text-ink-2 hover:text-ink"
        >
          {i18n.language === 'zh-CN' ? 'EN' : '中'}
        </button>
        {status === 'authed' && user ? (
          <div
            className="relative flex items-center"
            onKeyDown={(event) => {
              if (event.key === 'Escape') setMenuOpen(false);
            }}
          >
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="header-user-menu"
              onClick={() => setMenuOpen((open) => !open)}
              className="text-sm font-medium text-ink-2 hover:text-ink"
            >
              {user.name} ▾
            </button>
            {menuOpen && (
              <div
                id="header-user-menu"
                className="absolute top-full right-0 mt-2 w-36 rounded-card border border-line bg-card py-1 shadow-[var(--shadow-md)]"
              >
                <Link
                  to="/orders"
                  className="block px-4 py-2 text-sm text-ink-2 hover:bg-line-soft hover:text-ink"
                  onClick={() => setMenuOpen(false)}
                >
                  {t('nav.orders')}
                </Link>
                {user.role === 'ADMIN' && (
                  <Link
                    to="/admin"
                    className="block px-4 py-2 text-sm font-semibold text-brand hover:bg-line-soft"
                    onClick={() => setMenuOpen(false)}
                  >
                    {t('nav.admin')}
                  </Link>
                )}
                <Link
                  to="/account"
                  className="block px-4 py-2 text-sm text-ink-2 hover:bg-line-soft hover:text-ink"
                  onClick={() => setMenuOpen(false)}
                >
                  {t('nav.account')}
                </Link>
                <button
                  type="button"
                  className="w-full px-4 py-2 text-left text-sm text-ink-2 hover:bg-line-soft hover:text-ink"
                  onClick={() => {
                    setMenuOpen(false);
                    void signOut();
                  }}
                >
                  {t('nav.logout')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <Link to="/login" className="text-sm font-semibold text-brand">
              {t('nav.login')}
            </Link>
            <Link to="/register" className="text-sm text-ink-2 hover:text-ink">
              {t('nav.register')}
            </Link>
          </div>
        )}
        <Link to="/cart" aria-label={t('nav.cart')} className="relative text-ink-2 hover:text-ink">
          🛒
          {cartCount > 0 && (
            <span className="num absolute -top-1 -right-2 rounded-pill bg-brand px-1.5 text-[10px] font-semibold text-white">
              {cartCount > 99 ? '99+' : cartCount}
            </span>
          )}
        </Link>
      </div>
    </header>
  );
}
