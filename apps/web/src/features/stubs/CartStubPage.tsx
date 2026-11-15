import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../components/ui/EmptyState.js';

export function CartStubPage() {
  const { t } = useTranslation();
  return <EmptyState title={t('stubs.cartTitle')} description={t('stubs.cartDesc')} />;
}
