import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { CartItemPublic } from '@gm/shared';
import { Price } from '../../components/ui/Price.js';
import { QuantityStepper } from '../../components/ui/QuantityStepper.js';

export interface CartItemRowProps {
  item: CartItemPublic;
  onChangeQuantity: (quantity: number) => void;
  onRemove: () => void;
}

export function CartItemRow({ item, onChangeQuantity, onRemove }: CartItemRowProps) {
  const { t, i18n } = useTranslation();
  const name = i18n.language === 'zh-CN' ? item.nameI18n.zh : item.nameI18n.en;

  return (
    <div className="flex gap-4 border-b border-line-soft py-4 last:border-b-0">
      <Link
        to={`/products/${item.productId}`}
        className="h-24 w-20 shrink-0 overflow-hidden rounded-card bg-line-soft"
      >
        {item.imageUrl ? (
          <img src={item.imageUrl} alt={name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-2xl" aria-hidden>
            🛍️
          </div>
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link to={`/products/${item.productId}`} className="line-clamp-2 text-sm font-medium text-ink">
          {name}
        </Link>
        <p className="text-xs text-ink-3">{item.specName}</p>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <Price value={item.price} />
          <QuantityStepper
            value={item.quantity}
            min={1}
            max={Math.min(99, item.stock)}
            onChange={onChangeQuantity}
          />
          <span className="ml-auto">
            <Price value={item.price * item.quantity} />
          </span>
          <button
            type="button"
            aria-label={`${t('cart.remove')} ${name}`}
            className="text-xs text-ink-3 hover:text-danger"
            onClick={onRemove}
          >
            {t('cart.remove')}
          </button>
        </div>
      </div>
    </div>
  );
}
