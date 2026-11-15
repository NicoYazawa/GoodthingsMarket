import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../components/ui/EmptyState.js';

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <EmptyState
      title={t('notFound.title')}
      description={t('notFound.desc')}
      action={
        <Link to="/" className="font-semibold text-brand">
          {t('notFound.backHome')}
        </Link>
      }
    />
  );
}
