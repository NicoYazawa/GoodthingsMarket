import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/useAuth.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Spinner } from '../../components/ui/Spinner.js';

/** 管理端角色守卫：loading 保持加载；游客回登录；非 ADMIN 显示 403。 */
export function AdminGuard({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { user, status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (status === 'guest') {
    return <Navigate to={`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (user?.role !== 'ADMIN') {
    return (
      <EmptyState
        title={t('admin.forbidden')}
        description={t('admin.forbiddenDesc')}
        action={
          <Link to="/" className="font-semibold text-brand">
            {t('admin.backToStore')}
          </Link>
        }
      />
    );
  }
  return <>{children}</>;
}
