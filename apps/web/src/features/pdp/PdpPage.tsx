import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/ui/EmptyState.js';

/** 占位（Task 7 替换为真实详情页） */
export function PdpPage() {
  const { t } = useTranslation();
  return <EmptyState title={t('stubs.pdpTitle')} description={t('stubs.pdpDesc')} />;
}
