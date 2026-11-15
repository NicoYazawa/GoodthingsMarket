import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/ui/EmptyState.js';

/** 占位（Task 6 替换为真实列表页） */
export function PlpPage() {
  const { t } = useTranslation();
  return <EmptyState title={t('stubs.plpTitle')} description={t('stubs.plpDesc')} />;
}
