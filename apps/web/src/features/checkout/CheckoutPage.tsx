import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/client.js';
import { useCart } from '../../api/cart.js';
import { useAddresses } from '../../api/addresses.js';
import { useCreateOrder } from '../../api/orders.js';
import { AddressForm } from '../../components/address/AddressForm.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';
import { errorMessage } from '../../i18n/errors.js';
import { CheckoutAddress } from './CheckoutAddress.js';
import { CheckoutGoods } from './CheckoutGoods.js';
import { CheckoutSummary } from './CheckoutSummary.js';

export function CheckoutPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const cart = useCart();
  const addresses = useAddresses();
  const createOrder = useCreateOrder();
  const [addressId, setAddressId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  // 地址列表变化时校正选择：已选地址被删除/失效则回退到默认地址或第一条
  useEffect(() => {
    const list = addresses.data ?? [];
    if (addressId && list.some((address) => address.id === addressId)) return;
    const preferred = list.find((address) => address.isDefault) ?? list[0];
    setAddressId(preferred?.id ?? null);
  }, [addresses.data, addressId]);

  if (cart.isPending || addresses.isPending) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (cart.isError || addresses.isError) {
    return (
      <EmptyState
        title={t('checkout.loadFailed')}
        action={
          <Button
            onClick={() => {
              void cart.refetch();
              void addresses.refetch();
            }}
          >
            {t('common.retry')}
          </Button>
        }
      />
    );
  }
  if (!cart.data || cart.data.items.length === 0) {
    return (
      <EmptyState
        title={t('checkout.emptyCart')}
        action={<Button onClick={() => navigate('/products')}>{t('checkout.goShopping')}</Button>}
      />
    );
  }

  const selectedAddress = (addresses.data ?? []).find((address) => address.id === addressId);

  function submit() {
    if (!cart.data || !addressId) return;
    createOrder.mutate(
      {
        addressId,
        items: cart.data.items.map((item) => ({ skuId: item.skuId, quantity: item.quantity })),
      },
      {
        onSuccess: (order) => {
          toast.show(t('checkout.submitted'));
          navigate(`/orders/${order.id}`, { replace: true });
        },
        onError: (error) => {
          const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
          toast.show(errorMessage(i18n.language, code), 'danger');
        },
      },
    );
  }

  return (
    <div className="space-y-6">
      <ol aria-label={t('checkout.stepsLabel')} className="flex items-center gap-3 text-sm">
        <li className="flex items-center gap-2 font-semibold text-brand">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs text-white">1</span>
          {t('checkout.stepConfirm')}
        </li>
        <li aria-hidden className="h-px w-10 bg-line" />
        <li className="flex items-center gap-2 text-ink-3">
          <span className="flex h-6 w-6 items-center justify-center rounded-full border border-line text-xs">2</span>
          {t('checkout.stepPay')}
        </li>
        <li aria-hidden className="h-px w-10 bg-line" />
        <li className="flex items-center gap-2 text-ink-3">
          <span className="flex h-6 w-6 items-center justify-center rounded-full border border-line text-xs">3</span>
          {t('checkout.stepDone')}
        </li>
      </ol>

      <h1 className="text-2xl font-bold text-ink">{t('checkout.title')}</h1>

      <div className="grid gap-8 md:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <CheckoutAddress
            addresses={addresses.data ?? []}
            value={addressId}
            onChange={setAddressId}
            onAdd={() => setFormOpen(true)}
          />
          <CheckoutGoods items={cart.data.items} />
        </div>
        <CheckoutSummary
          totalAmount={cart.data.totalAmount}
          canSubmit={Boolean(selectedAddress) && !createOrder.isPending}
          submitting={createOrder.isPending}
          missingAddress={!selectedAddress}
          onSubmit={submit}
        />
      </div>

      {formOpen && (
        <AddressForm
          onClose={() => setFormOpen(false)}
          onSaved={(saved) => setAddressId(saved.id)}
        />
      )}
    </div>
  );
}
