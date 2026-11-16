import { useTranslation } from 'react-i18next';
import type { AddressPublic } from '@gm/shared';
import { Badge } from '../../components/ui/Badge.js';

export interface CheckoutAddressProps {
  addresses: AddressPublic[];
  value: string | null;
  onChange: (addressId: string) => void;
  onAdd: () => void;
}

export function CheckoutAddress({ addresses, value, onChange, onAdd }: CheckoutAddressProps) {
  const { t } = useTranslation();
  return (
    <section className="rounded-box border border-line bg-card p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-ink">{t('checkout.address')}</h2>
        <button type="button" className="text-sm text-brand" onClick={onAdd}>
          + {t('checkout.addAddress')}
        </button>
      </div>
      {addresses.length === 0 ? (
        <p className="mt-4 text-sm text-ink-3">{t('checkout.noAddress')}</p>
      ) : (
        <div className="mt-4 grid gap-3">
          {addresses.map((address) => (
            <label
              key={address.id}
              className={`flex cursor-pointer items-start gap-3 rounded-card border p-3 text-sm ${
                value === address.id ? 'border-brand bg-brand-soft' : 'border-line'
              }`}
            >
              <input
                type="radio"
                name="checkout-address"
                className="mt-1 h-4 w-4 accent-brand"
                checked={value === address.id}
                onChange={() => onChange(address.id)}
              />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">{address.receiverName}</span>
                  <span className="num text-ink-2">{address.phone}</span>
                  {address.isDefault && <Badge tone="green">{t('account.default')}</Badge>}
                </span>
                <span className="mt-1 block text-ink-2">
                  {address.province}
                  {address.city}
                  {address.district} {address.detail}
                </span>
              </span>
            </label>
          ))}
        </div>
      )}
    </section>
  );
}
