import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../../auth/useAuth.js';
import { Spinner } from '../../components/ui/Spinner.js';

/**
 * 登录守卫：启动续期时保持加载态（不闪现登录页）；游客回登录页并带站内 redirect。
 * 回跳目标由登录页的 safeRedirect 兜底（只接受站内路径）。
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (status === 'guest') {
    const redirect = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirect)}`} replace />;
  }
  return <>{children}</>;
}
