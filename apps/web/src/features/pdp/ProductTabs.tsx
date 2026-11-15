import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SkuPublic } from '@gm/shared';
import { Price } from '../../components/ui/Price.js';

type TabKey = 'desc' | 'spec' | 'reviews';

/** 商品详情 / 规格参数 / 用户评价（二期占位）。 */
export function ProductTabs({ description, skus }: { description: string; skus: SkuPublic[] }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabKey>('desc');
  const tabs: { key: TabKey; label: string }[] = [
    { key: 'desc', label: t('pdp.tabDesc') },
    { key: 'spec', label: t('pdp.tabSpec') },
    { key: 'reviews', label: t('pdp.tabReviews') },
  ];

  return (
    <section className="rounded-box border border-line bg-card">
      <div role="tablist" aria-label={t('pdp.tablist')} className="flex gap-1 border-b border-line px-4">
        {tabs.map((item) => (
          <button
            key={item.key}
            role="tab"
            type="button"
            aria-selected={tab === item.key}
            onClick={() => setTab(item.key)}
            className={`-mb-px border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
              tab === item.key ? 'border-brand text-brand' : 'border-transparent text-ink-2 hover:text-ink'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="p-6">
        {tab === 'desc' && <p className="text-sm leading-relaxed text-ink-2">{description}</p>}
        {tab === 'spec' && (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-ink-3">
                <th className="py-2 font-medium">{t('pdp.specName')}</th>
                <th className="py-2 font-medium">{t('pdp.price')}</th>
                <th className="py-2 font-medium">{t('pdp.stock')}</th>
                <th className="py-2 font-medium">{t('pdp.skuCode')}</th>
              </tr>
            </thead>
            <tbody>
              {skus.map((sku) => (
                <tr key={sku.id} className="border-t border-line-soft text-ink-2">
                  <td className="py-2">{sku.specName}</td>
                  <td className="py-2">
                    <Price value={sku.price} />
                  </td>
                  <td className="num py-2">{sku.stock}</td>
                  <td className="py-2">{sku.skuCode}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === 'reviews' && <p className="py-8 text-center text-sm text-ink-3">{t('pdp.reviewsPlaceholder')}</p>}
      </div>
    </section>
  );
}
