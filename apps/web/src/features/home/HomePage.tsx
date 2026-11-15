import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/ui/EmptyState.js';

/** 占位（Task 5 替换为真实首页） */
export function HomePage() {
  const { t } = useTranslation();
  return <EmptyState title={t('stubs.homeTitle')} description={t('stubs.homeDesc')} />;
}
