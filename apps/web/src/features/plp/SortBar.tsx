import { useTranslation } from 'react-i18next';
import { Select } from '../../components/ui/Select.js';

export type SortKey = 'newest' | 'price_asc' | 'price_desc';

export function SortBar({ value, onChange }: { value: SortKey; onChange: (value: SortKey) => void }) {
  const { t } = useTranslation();
  return (
    <Select
      aria-label={t('plp.sort')}
      value={value}
      onChange={(e) => onChange(e.target.value as SortKey)}
      options={[
        { value: 'newest', label: t('plp.sortNewest') },
        { value: 'price_asc', label: t('plp.sortPriceAsc') },
        { value: 'price_desc', label: t('plp.sortPriceDesc') },
      ]}
    />
  );
}
