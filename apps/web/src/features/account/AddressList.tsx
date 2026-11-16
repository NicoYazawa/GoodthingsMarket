import { useTranslation } from 'react-i18next';
import type { AddressPublic } from '@gm/shared';
import { Badge } from '../../components/ui/Badge.js';
import { EmptyState } from '../../components/ui/EmptyState.js';

export interface AddressListProps {
  addresses: AddressPublic[];
  onEdit: (address: AddressPublic) => void;
  onDelete: (address: AddressPublic) => void;
  /** 删除请求进行中：禁用操作防重复提交 */
  busy?: boolean;
}

export function AddressList({ addresses, onEdit, onDelete, busy }: AddressListProps) {
  const { t } = useTranslation();
  if (addresses.length === 0) {
    return <EmptyState title={t('account.empty')} description={t('account.emptySub')} />;
  }
  return (
    <ul className="space-y-3">
      {addresses.map((address) => (
        <li key={address.id} className="rounded-box border border-line bg-card p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{address.receiverName}</span>
                <span className="num text-sm text-ink-2">{address.phone}</span>
                {address.isDefault && <Badge tone="green">{t('account.default')}</Badge>}
              </div>
              <p className="mt-1 text-sm text-ink-2">
                {address.province}
                {address.city}
                {address.district} {address.detail}
              </p>
            </div>
            <div className="flex shrink-0 gap-3">
              <button type="button" className="text-sm text-brand disabled:opacity-40" disabled={busy} onClick={() => onEdit(address)}>
                {t('account.edit')}
              </button>
              <button
                type="button"
                className="text-sm text-ink-3 hover:text-danger disabled:opacity-40"
                disabled={busy}
                onClick={() => onDelete(address)}
              >
                {t('account.delete')}
              </button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
