import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button.js';
import { Price } from '../../components/ui/Price.js';

export interface CheckoutSummaryProps {
  totalAmount: number;
  canSubmit: boolean;
  submitting: boolean;
  missingAddress?: boolean;
  onSubmit: () => void;
}

export function CheckoutSummary({ totalAmount, canSubmit, submitting, missingAddress, onSubmit }: CheckoutSummaryProps) {
  const { t } = useTranslation();
  return (
    <aside className="h-fit rounded-box border border-line bg-card p-5 md:sticky md:top-[88px]">
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="text-ink-2">{t('checkout.goodsAmount')}</dt>
          <dd>
            <Price value={totalAmount} />
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-ink-2">{t('checkout.shipping')}</dt>
          <dd className="text-brand">{t('checkout.freeShipping')}</dd>
        </div>
        <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
          <dt>{t('checkout.payable')}</dt>
          <dd>
            <Price value={totalAmount} />
          </dd>
        </div>
      </dl>
      <Button className="mt-5 w-full" disabled={!canSubmit} loading={submitting} onClick={onSubmit}>
        {submitting ? t('checkout.submitting') : t('checkout.submit')}
      </Button>
      {missingAddress && <p className="mt-2 text-xs text-danger">{t('checkout.addressRequired')}</p>}
      <p className="mt-3 text-xs text-ink-3">{t('checkout.deadlineHint')}</p>
    </aside>
  );
}
