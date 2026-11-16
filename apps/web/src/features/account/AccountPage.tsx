import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { AddressPublic } from '@gm/shared';
import { ApiError } from '../../api/client.js';
import { useAddresses, useDeleteAddress } from '../../api/addresses.js';
import { useAuth } from '../../auth/useAuth.js';
import { AddressForm } from '../../components/address/AddressForm.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';
import { errorMessage } from '../../i18n/errors.js';
import { AddressList } from './AddressList.js';

export function AccountPage() {
  const { t, i18n } = useTranslation();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const addresses = useAddresses();
  const remove = useDeleteAddress();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AddressPublic | undefined>(undefined);

  function openCreate() {
    setEditing(undefined);
    setFormOpen(true);
  }

  function openEdit(address: AddressPublic) {
    setEditing(address);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditing(undefined);
  }

  function handleDelete(address: AddressPublic) {
    if (remove.isPending) return;
    if (!window.confirm(t('account.deleteConfirm'))) return;
    remove.mutate(address.id, {
      onSuccess: () => toast.show(t('account.deleted')),
      onError: (error) => {
        const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
        toast.show(errorMessage(i18n.language, code), 'danger');
      },
    });
  }

  return (
    <div className="grid gap-8 md:grid-cols-[260px_1fr]">
      <aside className="space-y-6">
        <div className="rounded-box border border-line bg-card p-5 text-center">
          <h2 className="sr-only">{t('account.profile')}</h2>
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand-soft text-2xl font-bold text-brand">
            {user?.name.slice(0, 1) ?? '·'}
          </div>
          <p className="mt-3 font-semibold text-ink">{user?.name}</p>
          <p className="text-xs text-ink-3">{user?.email}</p>
        </div>
        <nav aria-label={t('account.title')} className="space-y-1">
          <Link
            to="/orders"
            className="block rounded-card px-3 py-2 text-sm text-ink-2 hover:bg-line-soft hover:text-ink"
          >
            {t('account.menuOrders')}
          </Link>
          <span className="block rounded-card bg-brand-soft px-3 py-2 text-sm font-semibold text-brand">
            {t('account.menuAddress')}
          </span>
          <button
            type="button"
            className="block w-full rounded-card px-3 py-2 text-left text-sm text-ink-2 hover:bg-line-soft hover:text-ink"
            onClick={() => toast.show(t('nav.favSoon'))}
          >
            {t('account.menuFavorites')}
          </button>
          <button
            type="button"
            className="block w-full rounded-card px-3 py-2 text-left text-sm text-ink-2 hover:bg-line-soft hover:text-ink"
            onClick={() => document.getElementById('account-security')?.scrollIntoView({ behavior: 'smooth' })}
          >
            {t('account.menuSecurity')}
          </button>
        </nav>
      </aside>

      <div className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-ink">{t('account.addressTitle')}</h1>
            <p className="text-sm text-ink-3">{t('account.addressSub')}</p>
          </div>
          <Button onClick={openCreate}>+ {t('account.addAddress')}</Button>
        </div>

        {addresses.isPending ? (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        ) : addresses.isError ? (
          <EmptyState
            title={t('account.loadFailed')}
            action={<Button onClick={() => void addresses.refetch()}>{t('common.retry')}</Button>}
          />
        ) : (
          <AddressList addresses={addresses.data ?? []} onEdit={openEdit} onDelete={handleDelete} busy={remove.isPending} />
        )}

        <section id="account-security" className="rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{t('account.securityTitle')}</h2>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink-2">
            <span>
              {t('account.email')}：<b className="text-ink">{user?.email}</b>
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void signOut().finally(() => navigate('/', { replace: true }));
              }}
            >
              {t('account.logout')}
            </Button>
          </div>
        </section>
      </div>

      {formOpen && <AddressForm initial={editing} onClose={closeForm} />}
    </div>
  );
}
