import { useTranslation } from 'react-i18next';

export function Pagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  const { t } = useTranslation();
  if (totalPages <= 1) return null;

  const windowStart = Math.max(1, Math.min(page - 2, totalPages - 4));
  const windowEnd = Math.min(totalPages, windowStart + 4);
  const pages = Array.from({ length: windowEnd - windowStart + 1 }, (_, index) => windowStart + index);

  return (
    <nav aria-label={t('plp.pagination')} className="flex items-center justify-center gap-2 pt-8">
      <button
        type="button"
        aria-label={t('plp.prev')}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        className="rounded-pill border border-line px-4 py-1.5 text-sm text-ink-2 disabled:opacity-40"
      >
        ← {t('plp.prev')}
      </button>
      {pages.map((pageNumber) => (
        <button
          key={pageNumber}
          type="button"
          aria-current={pageNumber === page ? 'page' : undefined}
          onClick={() => onChange(pageNumber)}
          className={`num min-w-9 rounded-pill px-3 py-1.5 text-sm ${
            pageNumber === page ? 'bg-brand text-white' : 'border border-line text-ink-2 hover:text-ink'
          }`}
        >
          {pageNumber}
        </button>
      ))}
      <button
        type="button"
        aria-label={t('plp.next')}
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
        className="rounded-pill border border-line px-4 py-1.5 text-sm text-ink-2 disabled:opacity-40"
      >
        {t('plp.next')} →
      </button>
    </nav>
  );
}
