import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useProduct } from '../../api/catalog.js';
import { ApiError, apiFetchAuthed } from '../../api/client.js';
import { queryKeys } from '../../api/query-keys.js';
import { useAuth } from '../../auth/useAuth.js';
import { Button } from '../../components/ui/Button.js';
import { EmptyState } from '../../components/ui/EmptyState.js';
import { Price } from '../../components/ui/Price.js';
import { QuantityStepper } from '../../components/ui/QuantityStepper.js';
import { Spinner } from '../../components/ui/Spinner.js';
import { useToast } from '../../components/ui/Toast.js';
import { errorMessage } from '../../i18n/errors.js';
import { trackEvent } from '../../lib/track.js';
import { ImageGallery } from './ImageGallery.js';
import { ProductTabs } from './ProductTabs.js';
import { SkuSelector } from './SkuSelector.js';

export function PdpPage() {
  const { id = '' } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'zh-CN' ? 'zh' : 'en';
  const product = useProduct(id);
  const { status } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // 浏览埋点：每个商品详情页一次
  useEffect(() => {
    if (id) trackEvent({ type: 'PRODUCT_VIEW', source: 'DIRECT', productId: id });
  }, [id]);
  const [skuId, setSkuId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);

  // 换不同商品时默认选中第一个有货规格（无可售则首个），方便直接加购
  const initializedProductRef = useRef<string | null>(null);
  useEffect(() => {
    const data = product.data;
    if (!data || initializedProductRef.current === data.id) return;
    initializedProductRef.current = data.id;
    const preferred = data.skus.find((sku) => sku.stock > 0) ?? data.skus[0] ?? null;
    setSkuId(preferred?.id ?? null);
    setQuantity(1);
  }, [product.data]);
  useEffect(() => {
    setQuantity(1);
  }, [skuId]);

  if (product.isPending) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }
  if (product.isError || !product.data) {
    return (
      <EmptyState
        title={t('pdp.loadFailed')}
        action={<Button onClick={() => void product.refetch()}>{t('common.retry')}</Button>}
      />
    );
  }

  const data = product.data;
  const name = lang === 'zh' ? data.nameI18n.zh : data.nameI18n.en;
  const subtitle = lang === 'zh' ? data.nameI18n.en : data.nameI18n.zh;
  const description = lang === 'zh' ? data.descriptionI18n.zh : data.descriptionI18n.en;
  const selectedSku = data.skus.find((sku) => sku.id === skuId) ?? null;
  const maxQuantity = Math.max(1, Math.min(99, selectedSku?.stock ?? 99));
  const orderedImages = [...data.images].sort((a, b) => a.sort - b.sort);
  const selectedSkuIndex = data.skus.findIndex((sku) => sku.id === skuId);
  // 仅当图片数与 SKU 数一致才按规格顺序联动，避免「多图单规格」商品误切图片
  const specImageIndex = orderedImages.length === data.skus.length && selectedSkuIndex >= 0 ? selectedSkuIndex : 0;

  async function addToCart() {
    if (!selectedSku) return;
    if (status === 'guest') {
      navigate(`/login?redirect=${encodeURIComponent(`/products/${id}`)}`);
      return;
    }
    if (status !== 'authed') return; // 启动续期中：按钮已 disabled，不误判为游客

    try {
      await apiFetchAuthed('/cart/items', { method: 'POST', json: { skuId: selectedSku.id, quantity } });
      void queryClient.invalidateQueries({ queryKey: queryKeys.cart });
      toast.show(t('pdp.added'));
      trackEvent({ type: 'ADD_TO_CART', source: 'DIRECT', productId: data.id });
    } catch (error) {
      const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR';
      toast.show(errorMessage(i18n.language, code), 'danger');
    }
  }

  const stockLine = selectedSku
    ? selectedSku.stock === 0
      ? { text: t('pdp.oot'), className: 'text-ink-3' }
      : selectedSku.stock <= 10
        ? { text: t('pdp.lowStock', { count: selectedSku.stock }), className: 'text-danger' }
        : { text: t('pdp.stockAvailable', { count: selectedSku.stock }), className: 'text-success' }
    : null;

  return (
    <div className="space-y-8">
      <nav aria-label={t('plp.breadcrumb')} className="flex items-center gap-2 text-sm text-ink-3">
        <Link to="/" className="hover:text-ink">
          {t('plp.breadcrumbHome')}
        </Link>
        <span aria-hidden>/</span>
        <Link to={`/products?categoryId=${encodeURIComponent(data.categoryId)}`} className="hover:text-ink">
          {name}
        </Link>
      </nav>

      <div className="grid gap-10 md:grid-cols-2">
        <ImageGallery
          key={`${id}-${skuId ?? 'none'}`}
          images={orderedImages}
          alt={name}
          initialIndex={specImageIndex}
        />

        <div>
          <h1 className="text-3xl font-extrabold text-ink">{name}</h1>
          <p className="mt-2 text-xs tracking-[0.16em] text-ink-3 uppercase">{subtitle}</p>
          <div className="mt-5 flex items-baseline gap-3">
            <Price value={selectedSku?.price ?? data.minPrice} className="text-3xl" />
          </div>
          <p className="mt-4 text-sm leading-relaxed text-ink-2">{description}</p>

          <div className="mt-6">
            <SkuSelector key={id} skus={data.skus} value={skuId} onChange={setSkuId} />
          </div>

          {stockLine && <p className={`mt-4 text-sm font-medium ${stockLine.className}`}>{stockLine.text}</p>}

          <div className="mt-6 space-y-2">
            <div className="flex flex-wrap items-center gap-4">
              <div>
                <p className="mb-2 text-sm font-semibold text-ink">{t('pdp.qty')}</p>
                <QuantityStepper value={quantity} min={1} max={maxQuantity} onChange={setQuantity} />
              </div>
              <Button
                className="mt-5 flex-1"
                disabled={!selectedSku || selectedSku.stock === 0 || status === 'loading'}
                onClick={() => void addToCart()}
              >
                {selectedSku?.stock === 0 ? t('pdp.oot') : t('pdp.addToCart')}
              </Button>
            </div>
          </div>

          <ul className="mt-6 flex flex-wrap gap-4 rounded-card bg-brand-soft px-4 py-3 text-xs text-brand">
            <li>✓ {t('pdp.shipFree')}</li>
            <li>⏱ {t('pdp.ship48')}</li>
            <li>↺ {t('pdp.return7')}</li>
          </ul>
        </div>
      </div>

      <ProductTabs description={description} skus={data.skus} />
    </div>
  );
}
