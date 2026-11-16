import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import type { Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { createAddressSchema, type AddressPublic, type CreateAddressInput } from '@gm/shared';
import { ApiError } from '../../api/client.js';
import { useCreateAddress, useUpdateAddress } from '../../api/addresses.js';
import { errorMessage } from '../../i18n/errors.js';
import { Button } from '../ui/Button.js';
import { Input } from '../ui/Input.js';
import { useToast } from '../ui/Toast.js';

export interface AddressFormProps {
  /** 传入则编辑该地址，否则新增 */
  initial?: AddressPublic;
  onClose: () => void;
  onSaved?: (address: AddressPublic) => void;
}

export function AddressForm({ initial, onClose, onSaved }: AddressFormProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const create = useCreateAddress();
  const update = useUpdateAddress();
  const dialogRef = useRef<HTMLDivElement>(null);

  // 弹层可访问性：打开时聚焦第一个输入；Escape 关闭
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLInputElement>('input')?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const { register, handleSubmit, formState } = useForm<CreateAddressInput>({
    resolver: zodResolver(createAddressSchema) as Resolver<CreateAddressInput>,
    defaultValues: initial
      ? {
          receiverName: initial.receiverName,
          phone: initial.phone,
          province: initial.province,
          city: initial.city,
          district: initial.district,
          detail: initial.detail,
          isDefault: initial.isDefault,
        }
      : { isDefault: false },
  });

  const title = initial ? t('account.formTitleEdit') : t('account.formTitleCreate');
  const fieldError = (message: string | undefined) => (message ? t('account.fieldInvalid') : undefined);

  async function onSubmit(values: CreateAddressInput) {
    try {
      const saved = initial
        ? await update.mutateAsync({ id: initial.id, input: values })
        : await create.mutateAsync(values);
      toast.show(t(initial ? 'account.updated' : 'account.added'));
      onSaved?.(saved);
      onClose();
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
      toast.show(errorMessage(i18n.language, code), 'danger');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-lg rounded-box bg-card p-6 shadow-[var(--shadow-lg)]"
      >
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        <form className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={handleSubmit(onSubmit)}>
          <Input
            label={t('account.receiverName')}
            error={fieldError(formState.errors.receiverName?.message)}
            {...register('receiverName')}
          />
          <Input
            label={t('account.phone')}
            type="tel"
            error={fieldError(formState.errors.phone?.message)}
            {...register('phone')}
          />
          <Input label={t('account.province')} error={fieldError(formState.errors.province?.message)} {...register('province')} />
          <Input label={t('account.city')} error={fieldError(formState.errors.city?.message)} {...register('city')} />
          <Input label={t('account.district')} error={fieldError(formState.errors.district?.message)} {...register('district')} />
          <div className="md:col-span-2">
            <Input
              label={t('account.detail')}
              error={fieldError(formState.errors.detail?.message)}
              {...register('detail')}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-ink-2 md:col-span-2">
            <input type="checkbox" className="h-4 w-4 accent-brand" {...register('isDefault')} />
            {t('account.setDefault')}
          </label>
          <div className="flex justify-end gap-3 md:col-span-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('account.cancel')}
            </Button>
            <Button type="submit" loading={create.isPending || update.isPending}>
              {create.isPending || update.isPending ? t('account.saving') : t('account.save')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
