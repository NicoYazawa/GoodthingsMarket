import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createCategorySchema, updateCategorySchema, type CategoryNode } from '@gm/shared';
import { ApiError } from '../../api/client.js';
import { useCreateCategory, useDeleteCategory, useUpdateCategory } from '../../api/admin.js';
import { useCategories } from '../../api/catalog.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Input } from '../../components/ui/Input.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';
import { errorMessage } from '../../i18n/errors.js';

interface FlatCategory {
  id: string;
  parentId: string | null;
  slug: string;
  nameZh: string;
  nameEn: string;
  sort: number;
  depth: number;
}

function flatten(nodes: CategoryNode[] | undefined, depth = 0): FlatCategory[] {
  return (nodes ?? []).flatMap((node) => [
    { id: node.id, parentId: node.parentId, slug: node.slug, nameZh: node.nameI18n.zh, nameEn: node.nameI18n.en, sort: node.sort, depth },
    ...flatten(node.children, depth + 1),
  ]);
}

export function AdminCategoriesPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const categories = useCategories();
  const createCategory = useCreateCategory();
  const updateCategory = useUpdateCategory();
  const deleteCategory = useDeleteCategory();

  const [editId, setEditId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [slug, setSlug] = useState('');
  const [nameZh, setNameZh] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [parentId, setParentId] = useState('');
  const [sort, setSort] = useState('0');

  const flat = flatten(categories.data);
  // 父级下拉排除自身与后代（后端会拒绝循环引用）
  const excludedIds = new Set<string>();
  if (editId) {
    const collect = (parent: string) => {
      for (const row of flat.filter((item) => item.parentId === parent)) {
        excludedIds.add(row.id);
        collect(row.id);
      }
    };
    excludedIds.add(editId);
    collect(editId);
  }
  const pending = createCategory.isPending || updateCategory.isPending;

  function toastError(error: unknown) {
    const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
    toast.show(errorMessage(i18n.language, code), 'danger');
  }

  function openCreate() {
    setEditId(null);
    setSlug('');
    setNameZh('');
    setNameEn('');
    setParentId('');
    setSort('0');
    setFormOpen(true);
  }

  function openEdit(row: FlatCategory) {
    setEditId(row.id);
    setSlug(row.slug);
    setNameZh(row.nameZh);
    setNameEn(row.nameEn);
    setParentId(row.parentId ?? '');
    setSort(String(row.sort));
    setFormOpen(true);
  }

  function submit() {
    const base = {
      slug: slug.trim(),
      nameI18n: { zh: nameZh.trim(), en: nameEn.trim() },
      sort: Number(sort),
      ...(parentId ? { parentId } : {}),
    };
    if (editId) {
      // 编辑：显式提交 parentId（空串 = 移回根级 → null）
      const parsed = updateCategorySchema.safeParse({ ...base, parentId: parentId || null });
      if (!parsed.success) {
        toast.show(t('admin.formInvalid'), 'danger');
        return;
      }
      updateCategory.mutate(
        { id: editId, input: parsed.data },
        {
          onSuccess: () => {
            toast.show(t('admin.categoryUpdated'));
            setFormOpen(false);
          },
          onError: toastError,
        },
      );
      return;
    }
    const parsed = createCategorySchema.safeParse(base);
    if (!parsed.success) {
      toast.show(t('admin.formInvalid'), 'danger');
      return;
    }
    createCategory.mutate(parsed.data, {
      onSuccess: () => {
        toast.show(t('admin.categoryCreated'));
        setFormOpen(false);
      },
      onError: toastError,
    });
  }

  function remove(row: FlatCategory) {
    if (!window.confirm(t('admin.deleteCategoryConfirm'))) return;
    deleteCategory.mutate(row.id, {
      onSuccess: () => toast.show(t('admin.categoryDeleted')),
      onError: toastError,
    });
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink">{t('admin.categoriesTitle')}</h1>
          <p className="text-sm text-ink-3">{t('admin.categoriesSub')}</p>
        </div>
        <Button type="button" onClick={openCreate}>
          + {t('admin.newCategory')}
        </Button>
      </div>

      {formOpen && (
        <section className="space-y-3 rounded-box border border-line bg-card p-5">
          <h2 className="text-sm font-semibold text-ink">{editId ? t('admin.editCategory') : t('admin.newCategory')}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            <Input label={t('admin.slug')} value={slug} onChange={(event) => setSlug(event.target.value)} />
            <Input label={t('admin.nameZh')} value={nameZh} onChange={(event) => setNameZh(event.target.value)} />
            <Input label={t('admin.nameEn')} value={nameEn} onChange={(event) => setNameEn(event.target.value)} />
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-ink">{t('admin.parentCategory')}</span>
              <select
                aria-label={t('admin.parentCategory')}
                value={parentId}
                onChange={(event) => setParentId(event.target.value)}
                className="h-10 rounded-card border border-line bg-card px-3 text-sm"
              >
                <option value="">{t('admin.rootCategory')}</option>
                {flat.filter((row) => !excludedIds.has(row.id)).map((row) => (
                  <option key={row.id} value={row.id}>
                    {'— '.repeat(row.depth)}
                    {row.nameZh}
                  </option>
                ))}
              </select>
            </label>
            <Input label={t('admin.sort')} inputMode="numeric" value={sort} onChange={(event) => setSort(event.target.value)} />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
              {t('admin.cancel')}
            </Button>
            <Button type="button" loading={pending} onClick={submit}>
              {t('admin.save')}
            </Button>
          </div>
        </section>
      )}

      {categories.isPending ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : categories.isError ? (
        <EmptyState title={t('admin.loadFailed')} action={<Button onClick={() => void categories.refetch()}>{t('common.retry')}</Button>} />
      ) : flat.length === 0 ? (
        <EmptyState title={t('admin.emptyCategories')} />
      ) : (
        <ul className="divide-y divide-line rounded-box border border-line bg-card">
          {flat.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3" style={{ paddingLeft: 16 + row.depth * 20 }}>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-ink">{row.nameZh}</p>
                <p className="text-xs text-ink-3">
                  {row.nameEn} · {row.slug}
                </p>
              </div>
              <span className="text-xs text-ink-3">sort {row.sort}</span>
              <button type="button" className="text-sm text-brand" onClick={() => openEdit(row)}>
                {t('admin.edit')}
              </button>
              <button type="button" className="text-sm text-ink-3 hover:text-danger" onClick={() => remove(row)}>
                {t('admin.delete')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
