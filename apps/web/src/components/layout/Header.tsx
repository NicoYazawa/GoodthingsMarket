import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/useAuth.js';
import { useToast } from '../ui/Toast.js';
import { switchLanguage } from '../../i18n/index.js';

export function Header() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, status, signOut } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');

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
          <div className="flex items-center gap-3">
            <span className="text-sm text-ink-2">{user.name}</span>
            <button type="button" className="text-sm text-ink-2 hover:text-ink" onClick={() => void signOut()}>
              {t('nav.logout')}
            </button>
          </div>
        ) : (
          <Link to="/login" className="text-sm font-semibold text-brand">
            {t('nav.login')}
          </Link>
        )}
        <Link to="/cart" aria-label={t('nav.cart')} className="relative text-ink-2 hover:text-ink">
          🛒
        </Link>
      </div>
    </header>
  );
}
