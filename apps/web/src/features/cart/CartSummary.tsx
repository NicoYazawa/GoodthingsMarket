import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button.js';
import { Price } from '../../components/ui/Price.js';

export function CartSummary({ totalAmount, onCheckout }: { totalAmount: number; onCheckout: () => void }) {
  const { t } = useTranslation();
  return (
    <aside className="h-fit rounded-box border border-line bg-card p-6 md:sticky md:top-[88px]">
      <h2 className="text-sm font-semibold text-ink">{t('cart.summary')}</h2>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="text-ink-2">{t('cart.goodsAmount')}</dt>
          <dd>
            <Price value={totalAmount} />
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-ink-2">{t('cart.shipping')}</dt>
          <dd className="text-brand">{t('cart.freeShipping')}</dd>
        </div>
        <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
          <dt>{t('cart.payable')}</dt>
          <dd>
            <Price value={totalAmount} />
          </dd>
        </div>
      </dl>
      <Button className="mt-5 w-full" onClick={onCheckout}>
        {t('cart.checkout')}
      </Button>
    </aside>
  );
}
