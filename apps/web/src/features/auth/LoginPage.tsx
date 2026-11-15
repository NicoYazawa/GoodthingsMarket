import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/ui/EmptyState.js';

/** 占位（Task 4 替换为真实登录页） */
export function LoginPage() {
  const { t } = useTranslation();
  return <EmptyState title={t('auth.loginTitle')} description={t('stubs.authDesc')} />;
}
