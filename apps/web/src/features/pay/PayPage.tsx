import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { PaymentProviderName } from '@gm/shared';
import { ApiError } from '../../api/client.js';
import { useOrder } from '../../api/orders.js';
import { useCreatePayment } from '../../api/payments.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Price } from '../../components/ui/Price.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';
import { errorMessage } from '../../i18n/errors.js';
import { formatDateTime } from '../../lib/format.js';

const PROVIDERS: { value: PaymentProviderName; labelKey: string; subKey: string }[] = [
  { value: 'ALIPAY', labelKey: 'pay.alipay', subKey: 'pay.alipaySub' },
  { value: 'STRIPE', labelKey: 'pay.stripe', subKey: 'pay.stripeSub' },
];

export function PayPage() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const order = useOrder(id);
  const createPayment = useCreatePayment(id);
  const [provider, setProvider] = useState<PaymentProviderName>('ALIPAY');
  // 防快速双击重复创建支付单（loading 状态的 DOM 更新可能晚于第二次点击）
  const submittingRef = useRef(false);

  if (order.isPending) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (order.isError || !order.data) {
    return (
      <EmptyState
        title={t('pay.loadFailed')}
        action={<Button onClick={() => void order.refetch()}>{t('common.retry')}</Button>}
      />
    );
  }

  const detail = order.data;
  const expired = detail.cancelDeadline !== null && new Date(detail.cancelDeadline).getTime() <= Date.now();
  const payable = detail.status === 'PENDING_PAYMENT' && !expired;
  if (!payable) {
    return (
      <EmptyState
        title={expired ? t('pay.expired') : t('pay.notPayable')}
        description={expired ? t('pay.expiredDesc') : t('pay.notPayableDesc')}
        action={
          <Link to={`/orders/${detail.id}`} className="font-semibold text-brand">
            {t('pay.backToOrder')}
          </Link>
        }
      />
    );
  }

  function submit() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    createPayment.mutate(provider, {
      onSuccess: (result) => window.location.assign(result.payUrl),
      onError: (error) => {
        const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
        toast.show(errorMessage(i18n.language, code), 'danger');
      },
      onSettled: () => {
        submittingRef.current = false;
      },
    });
  }

  return (
    <div className="mx-auto max-w-[720px] space-y-6">
      <h1 className="text-2xl font-bold text-ink">{t('pay.title')}</h1>

      <section className="rounded-box border border-line bg-card p-5">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-ink-2">{t('pay.orderNo')}</dt>
            <dd className="num font-medium text-ink">{detail.orderNo}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-2">{t('pay.amount')}</dt>
            <dd>
              <Price value={detail.totalAmount} className="text-xl" />
            </dd>
          </div>
          {detail.cancelDeadline && (
            <div className="flex justify-between">
              <dt className="text-ink-2">{t('pay.deadline')}</dt>
              <dd className="text-ink">{formatDateTime(detail.cancelDeadline, i18n.language)}</dd>
            </div>
          )}
        </dl>
      </section>

      <fieldset className="rounded-box border border-line bg-card p-5">
        <legend className="px-2 text-sm font-semibold text-ink">{t('pay.method')}</legend>
        <div className="mt-3 grid gap-3">
          {PROVIDERS.map((item) => (
            <label
              key={item.value}
              className={`flex cursor-pointer items-start gap-3 rounded-card border p-3 text-sm ${
                provider === item.value ? 'border-brand bg-brand-soft' : 'border-line'
              }`}
            >
              <input
                type="radio"
                name="pay-provider"
                className="mt-1 h-4 w-4 accent-brand"
                checked={provider === item.value}
                onChange={() => setProvider(item.value)}
              />
              <span>
                <span className="block font-semibold text-ink">{t(item.labelKey)}</span>
                <span className="block text-xs text-ink-3">{t(item.subKey)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Button className="w-full" loading={createPayment.isPending} onClick={submit}>
        {createPayment.isPending ? t('pay.submitting') : t('pay.submit')}
      </Button>
      <p className="text-center text-xs text-ink-3">{t('pay.secureTip')}</p>
    </div>
  );
}
