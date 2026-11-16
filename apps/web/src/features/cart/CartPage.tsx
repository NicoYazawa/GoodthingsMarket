import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/client.js';
import { useCart, useRemoveCartItem, useUpdateCartItem } from '../../api/cart.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';
import { errorMessage } from '../../i18n/errors.js';
import { CartItemRow } from './CartItemRow.js';
import { CartSummary } from './CartSummary.js';

export function CartPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const cart = useCart();
  const update = useUpdateCartItem();
  const remove = useRemoveCartItem();

  const items = cart.data?.items ?? [];
  const count = items.reduce((sum, item) => sum + item.quantity, 0);

  function toastError(error: unknown) {
    const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
    toast.show(errorMessage(i18n.language, code), 'danger');
  }

  function handleQuantity(itemId: string, quantity: number) {
    update.mutate({ itemId, quantity }, { onError: toastError });
  }

  function handleRemove(itemId: string) {
    remove.mutate(itemId, { onSuccess: () => toast.show(t('cart.removed')), onError: toastError });
  }

  if (cart.isPending) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (cart.isError) {
    return (
      <EmptyState
        title={t('cart.loadFailed')}
        action={<Button onClick={() => void cart.refetch()}>{t('common.retry')}</Button>}
      />
    );
  }
  if (items.length === 0) {
    return (
      <EmptyState
        title={t('cart.empty')}
        description={t('cart.emptySub')}
        action={<Button onClick={() => navigate('/products')}>{t('cart.goShopping')}</Button>}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t('cart.title')}</h1>
          <p className="text-xs tracking-[0.16em] text-ink-3">{t('cart.titleEn')}</p>
        </div>
        <span className="text-sm text-ink-3">{t('cart.itemCount', { count })}</span>
      </div>

      <div className="grid gap-8 md:grid-cols-[1fr_320px]">
        <div className="rounded-box border border-line bg-card px-6 py-2">
          {items.map((item) => (
            <CartItemRow
              key={item.id}
              item={item}
              onChangeQuantity={(quantity) => handleQuantity(item.id, quantity)}
              onRemove={() => handleRemove(item.id)}
            />
          ))}
        </div>
        <CartSummary totalAmount={cart.data?.totalAmount ?? 0} onCheckout={() => navigate('/checkout')} />
      </div>
    </div>
  );
}
