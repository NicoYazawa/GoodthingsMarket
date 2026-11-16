import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  createProductSchema,
  updateProductSchema,
  type CategoryNode,
  type ProductPublic,
  type UpdateProductInput,
} from '@gm/shared';
import { ApiError } from '../../api/client.js';
import { useAdminProduct, useSaveProduct } from '../../api/admin.js';
import { useCategories } from '../../api/catalog.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Input } from '../../components/ui/Input.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';
import { errorMessage } from '../../i18n/errors.js';

type ProductStatus = 'DRAFT' | 'ON_SALE' | 'OFF_SALE';

interface SkuRow {
  /** 编辑模式保留既有 SKU id（否则后端会删除重建 SKU，购物车引用失效）。 */
  id?: string;
  specName: string;
  price: string;
  stock: string;
  skuCode: string;
}

const EMPTY_SKU: SkuRow = { specName: '', price: '', stock: '0', skuCode: '' };

interface FlatCategory {
  id: string;
  label: string;
  depth: number;
}

function flattenCategories(nodes: CategoryNode[] | undefined, depth = 0): FlatCategory[] {
  return (nodes ?? []).flatMap((node) => [
    { id: node.id, label: node.nameI18n.zh || node.nameI18n.en, depth },
    ...flattenCategories(node.children, depth + 1),
  ]);
}

export function AdminProductEditorPage() {
  const { id } = useParams();
  const isNew = !id;
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const product = useAdminProduct(id ?? '');
  const categories = useCategories();
  const save = useSaveProduct(isNew ? 'create' : 'edit', id);
  // 每个商品只回填一次：避免后台 refetch（如窗口聚焦）覆盖未保存的输入
  const hydratedIdRef = useRef<string | null>(null);

  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<ProductStatus>('DRAFT');
  const [nameZh, setNameZh] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [descZh, setDescZh] = useState('');
  const [descEn, setDescEn] = useState('');
  const [images, setImages] = useState<string[]>(['']);
  const [skus, setSkus] = useState<SkuRow[]>([{ ...EMPTY_SKU }]);

  useEffect(() => {
    const data: ProductPublic | undefined = product.data;
    if (!data || hydratedIdRef.current === data.id) return;
    hydratedIdRef.current = data.id;
    setCategoryId(data.categoryId);
    setStatus(data.status);
    setNameZh(data.nameI18n.zh);
    setNameEn(data.nameI18n.en);
    setDescZh(data.descriptionI18n.zh);
    setDescEn(data.descriptionI18n.en);
    setImages(data.images.length > 0 ? data.images.map((image) => image.url) : ['']);
    setSkus(
      data.skus.length > 0
        ? data.skus.map((sku) => ({
            id: sku.id,
            specName: sku.specName,
            price: String(sku.price),
            stock: String(sku.stock),
            skuCode: sku.skuCode,
          }))
        : [{ ...EMPTY_SKU }],
    );
  }, [product.data]);

  function toastError(error: unknown) {
    const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
    toast.show(errorMessage(i18n.language, code), 'danger');
  }

  function submit() {
    const imageRows = images
      .map((url) => url.trim())
      .filter(Boolean)
      .map((url, index) => ({ url, sort: index }));
    const skuValues = (sku: SkuRow) => ({
      specName: sku.specName.trim(),
      price: Number(sku.price),
      stock: Number(sku.stock),
      skuCode: sku.skuCode.trim(),
    });

    if (isNew) {
      const parsed = createProductSchema.safeParse({
        categoryId,
        status,
        nameI18n: { zh: nameZh.trim(), en: nameEn.trim() },
        descriptionI18n: { zh: descZh.trim(), en: descEn.trim() },
        images: imageRows,
        skus: skus.map(skuValues),
      });
      if (!parsed.success) {
        toast.show(t('admin.formInvalid'), 'danger');
        return;
      }
      save.mutate(parsed.data, {
        onSuccess: () => {
          toast.show(t('admin.saved'));
          navigate('/admin/products');
        },
        onError: toastError,
      });
      return;
    }

    // 编辑：保留既有 SKU id 并用 updateProductSchema 校验（id 稳定，购物车引用不失效）
    const payload: UpdateProductInput = {
      categoryId,
      status,
      nameI18n: { zh: nameZh.trim(), en: nameEn.trim() },
      descriptionI18n: { zh: descZh.trim(), en: descEn.trim() },
      images: imageRows,
      skus: skus.map((sku) => ({ ...skuValues(sku), ...(sku.id ? { id: sku.id } : {}) })),
    };
    const parsed = updateProductSchema.safeParse(payload);
    if (!parsed.success) {
      toast.show(t('admin.formInvalid'), 'danger');
      return;
    }
    save.mutate(parsed.data, {
      onSuccess: () => {
        toast.show(t('admin.saved'));
        navigate('/admin/products');
      },
      onError: toastError,
    });
  }

  if (!isNew && product.isPending) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (!isNew && (product.isError || !product.data)) {
    return (
      <EmptyState
        title={t('admin.loadFailed')}
        action={<Button onClick={() => void product.refetch()}>{t('common.retry')}</Button>}
      />
    );
  }

  const categoryOptions = flattenCategories(categories.data);

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-ink">{isNew ? t('admin.newProduct') : t('admin.editProduct')}</h1>
        <p className="text-sm text-ink-3">{t('admin.editorSub')}</p>
      </div>

      <section className="grid gap-4 rounded-box border border-line bg-card p-5 md:grid-cols-2">
        <Input label={t('admin.nameZh')} value={nameZh} onChange={(event) => setNameZh(event.target.value)} />
        <Input label={t('admin.nameEn')} value={nameEn} onChange={(event) => setNameEn(event.target.value)} />
        <Input label={t('admin.descZh')} value={descZh} onChange={(event) => setDescZh(event.target.value)} />
        <Input label={t('admin.descEn')} value={descEn} onChange={(event) => setDescEn(event.target.value)} />
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-ink">{t('admin.category')}</span>
          <select
            aria-label={t('admin.category')}
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className="h-10 rounded-card border border-line bg-card px-3 text-sm"
          >
            <option value="">{t('admin.selectCategory')}</option>
            {categoryOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {'— '.repeat(option.depth)}
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-ink">{t('admin.productStatus')}</span>
          <select
            aria-label={t('admin.productStatus')}
            value={status}
            onChange={(event) => setStatus(event.target.value as ProductStatus)}
            className="h-10 rounded-card border border-line bg-card px-3 text-sm"
          >
            <option value="DRAFT">{t('admin.statusDraft')}</option>
            <option value="ON_SALE">{t('admin.statusOnSale')}</option>
            <option value="OFF_SALE">{t('admin.statusOffSale')}</option>
          </select>
        </label>
      </section>

      <section className="rounded-box border border-line bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">{t('admin.images')}</h2>
          <Button type="button" size="sm" variant="secondary" onClick={() => setImages((prev) => [...prev, ''])}>
            + {t('admin.addImage')}
          </Button>
        </div>
        <div className="mt-3 space-y-2">
          {images.map((url, index) => (
            <div key={index} className="flex items-end gap-2">
              <div className="flex-1">
                <Input
                  aria-label={t('admin.imageUrl')}
                  placeholder="https://..."
                  value={url}
                  onChange={(event) => setImages((prev) => prev.map((item, i) => (i === index ? event.target.value : item)))}
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setImages((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev))}
              >
                {t('admin.remove')}
              </Button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-box border border-line bg-card p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink">{t('admin.skus')}</h2>
          <Button type="button" size="sm" variant="secondary" onClick={() => setSkus((prev) => [...prev, { ...EMPTY_SKU }])}>
            + {t('admin.addSku')}
          </Button>
        </div>
        <div className="mt-3 space-y-3">
          {skus.map((sku, index) => (
            <div key={index} className="grid gap-2 md:grid-cols-[1.4fr_1fr_1fr_1fr_auto]">
              <Input
                aria-label={t('admin.specName')}
                placeholder={t('admin.specName')}
                value={sku.specName}
                onChange={(event) => setSkus((prev) => prev.map((row, i) => (i === index ? { ...row, specName: event.target.value } : row)))}
              />
              <Input
                aria-label={t('admin.price')}
                placeholder={t('admin.price')}
                inputMode="decimal"
                value={sku.price}
                onChange={(event) => setSkus((prev) => prev.map((row, i) => (i === index ? { ...row, price: event.target.value } : row)))}
              />
              <Input
                aria-label={t('admin.stock')}
                placeholder={t('admin.stock')}
                inputMode="numeric"
                value={sku.stock}
                onChange={(event) => setSkus((prev) => prev.map((row, i) => (i === index ? { ...row, stock: event.target.value } : row)))}
              />
              <Input
                aria-label={t('admin.skuCode')}
                placeholder={t('admin.skuCode')}
                value={sku.skuCode}
                onChange={(event) => setSkus((prev) => prev.map((row, i) => (i === index ? { ...row, skuCode: event.target.value } : row)))}
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setSkus((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev))}
              >
                {t('admin.remove')}
              </Button>
            </div>
          ))}
        </div>
      </section>

      <div className="flex justify-end gap-3">
        <Button type="button" variant="secondary" onClick={() => navigate('/admin/products')}>
          {t('admin.cancel')}
        </Button>
        <Button type="button" loading={save.isPending} onClick={submit}>
          {save.isPending ? t('admin.saving') : t('admin.save')}
        </Button>
      </div>
    </div>
  );
}
