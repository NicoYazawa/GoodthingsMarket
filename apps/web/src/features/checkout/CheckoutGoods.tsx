import { useTranslation } from 'react-i18next';
import type { CartPublic } from '@gm/shared';
import { Price } from '../../components/ui/Price.js';

export function CheckoutGoods({ items }: { items: CartPublic['items'] }) {
  const { t, i18n } = useTranslation();
  return (
    <section className="rounded-box border border-line bg-card p-5">
      <h2 className="text-sm font-semibold text-ink">{t('checkout.goods')}</h2>
      <ul className="mt-3 divide-y divide-line-soft">
        {items.map((item) => {
          const name = i18n.language === 'zh-CN' ? item.nameI18n.zh : item.nameI18n.en;
          return (
            <li key={item.id} className="flex items-center gap-3 py-3">
              <span className="h-16 w-14 shrink-0 overflow-hidden rounded-card bg-line-soft">
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt={name} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center text-xl" aria-hidden>
                    🛍️
                  </span>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-1 text-sm font-medium text-ink">{name}</span>
                <span className="block text-xs text-ink-3">{item.specName}</span>
              </span>
              <span className="num text-xs text-ink-3">× {item.quantity}</span>
              <span className="shrink-0">
                <Price value={item.price * item.quantity} />
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
