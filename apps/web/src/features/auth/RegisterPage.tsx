import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/ui/EmptyState.js';

/** 占位（Task 4 替换为真实注册页） */
export function RegisterPage() {
  const { t } = useTranslation();
  return <EmptyState title={t('auth.registerTitle')} description={t('stubs.authDesc')} />;
}
