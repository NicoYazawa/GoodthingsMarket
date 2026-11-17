import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CategoryNode } from '@gm/shared';
import { Button } from '../../components/ui/Button.js';
import { Input } from '../../components/ui/Input.js';

const QUICK_RANGES = [
  { key: 'r0', min: 0, max: 100, label: '¥0-100' },
  { key: 'r1', min: 100, max: 300, label: '¥100-300' },
  { key: 'r2', min: 300, max: undefined, label: '¥300+' },
] as const;

export interface FilterSidebarProps {
  categories: CategoryNode[] | undefined;
  categoriesLoading: boolean;
  selectedCategoryId: string | null;
  onSelectCategory: (id: string | null) => void;
  minPrice?: number;
  maxPrice?: number;
  onApplyPrice: (min: number | undefined, max: number | undefined) => void;
}

export function FilterSidebar({
  categories,
  categoriesLoading,
  selectedCategoryId,
  onSelectCategory,
  minPrice,
  maxPrice,
  onApplyPrice,
}: FilterSidebarProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'zh-CN' ? 'zh' : 'en';
  const [customMin, setCustomMin] = useState(minPrice !== undefined ? String(minPrice) : '');
  const [customMax, setCustomMax] = useState(maxPrice !== undefined ? String(maxPrice) : '');
  const [priceError, setPriceError] = useState<string | null>(null);

  function submitPrice(event: React.FormEvent) {
    event.preventDefault();
    const min = customMin.trim() === '' ? undefined : Number(customMin);
    const max = customMax.trim() === '' ? undefined : Number(customMax);
    const valid = (v: number | undefined) => v === undefined || (Number.isFinite(v) && v >= 0);
    if (!valid(min) || !valid(max)) {
      setPriceError(t('plp.priceInvalid'));
      return;
    }
    if (min !== undefined && max !== undefined && min > max) {
      setPriceError(t('plp.priceOrder'));
      return;
    }
    setPriceError(null);
    onApplyPrice(min, max);
  }

  return (
    <aside aria-label={t('plp.filters')} className="w-full shrink-0 md:w-60">
      <div className="space-y-8">
        <section>
          <h3 className="mb-3 text-sm font-semibold text-ink">{t('plp.categoryFilter')}</h3>
          {categoriesLoading ? (
            <p className="text-sm text-ink-3">{t('common.loading')}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              <li>
                <button
                  type="button"
                  aria-pressed={selectedCategoryId === null}
                  onClick={() => onSelectCategory(null)}
                  className={`w-full rounded-card px-2 py-1 text-left ${
                    selectedCategoryId === null ? 'bg-brand-soft font-semibold text-brand' : 'text-ink-2 hover:text-ink'
                  }`}
                >
                  {t('common.all')}
                </button>
              </li>
              {(categories ?? []).map((category) => (
                <li key={category.id}>
                  <button
                    type="button"
                    aria-pressed={selectedCategoryId === category.id}
                    onClick={() => onSelectCategory(selectedCategoryId === category.id ? null : category.id)}
                    className={`w-full rounded-card px-2 py-1 text-left ${
                      selectedCategoryId === category.id
                        ? 'bg-brand-soft font-semibold text-brand'
                        : 'text-ink-2 hover:text-ink'
                    }`}
                  >
                    {category.nameI18n[lang]}
                  </button>
                  {category.children.length > 0 && (
                    <ul className="ml-3 border-l border-line-soft pl-2">
                      {category.children.map((child) => (
                        <li key={child.id}>
                          <button
                            type="button"
                            aria-pressed={selectedCategoryId === child.id}
                            onClick={() => onSelectCategory(selectedCategoryId === child.id ? null : child.id)}
                            className={`w-full rounded-card px-2 py-1 text-left ${
                              selectedCategoryId === child.id
                                ? 'bg-brand-soft font-semibold text-brand'
                                : 'text-ink-3 hover:text-ink'
                            }`}
                          >
                            {child.nameI18n[lang]}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="mb-3 text-sm font-semibold text-ink">{t('plp.priceFilter')}</h3>
          <div className="mb-3 flex flex-wrap gap-2">
            {QUICK_RANGES.map((range) => (
              <button
                key={range.key}
                type="button"
                onClick={() => {
                  setCustomMin(range.min === 0 ? '' : String(range.min));
                  setCustomMax(range.max === undefined ? '' : String(range.max));
                  setPriceError(null);
                  onApplyPrice(range.min, range.max);
                }}
                className="rounded-pill border border-line px-3 py-1 text-xs text-ink-2 hover:border-brand hover:text-brand"
              >
                {range.label}
              </button>
            ))}
          </div>
          <form className="space-y-2" onSubmit={submitPrice}>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
              <Input
                aria-label={t('plp.minPrice')}
                containerClassName="min-w-0"
                className="w-full"
                inputMode="numeric"
                placeholder={t('plp.minPrice')}
                value={customMin}
                onChange={(e) => setCustomMin(e.target.value)}
              />
              <span className="text-ink-3">—</span>
              <Input
                aria-label={t('plp.maxPrice')}
                containerClassName="min-w-0"
                className="w-full"
                inputMode="numeric"
                placeholder={t('plp.maxPrice')}
                value={customMax}
                onChange={(e) => setCustomMax(e.target.value)}
              />
            </div>
            {priceError && <p className="text-xs text-danger">{priceError}</p>}
            <Button type="submit" size="sm" variant="secondary" className="w-full">
              {t('plp.apply')}
            </Button>
          </form>
        </section>
      </div>
    </aside>
  );
}