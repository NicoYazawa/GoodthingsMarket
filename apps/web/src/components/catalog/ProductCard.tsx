import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { ProductListItem } from '@gm/shared';
import { Price } from '../ui/Price.js';
import { trackEvent } from '../../lib/track.js';

/** 商品卡：图 4:5 / 标题两行 / 首个 SKU 规格 / 价格。收藏 ♡ 属二期（M7），不渲染。 */
export function ProductCard({ product }: { product: ProductListItem }) {
  const { i18n } = useTranslation();
  const name = i18n.language === 'zh-CN' ? product.nameI18n.zh : product.nameI18n.en;
  const cover = [...product.images].sort((a, b) => a.sort - b.sort)[0];
  const firstSku = product.skus[0];

  return (
    <Link
      to={`/products/${product.id}`}
      onClick={() => trackEvent({ type: 'PRODUCT_CLICK', source: 'STANDARD', productId: product.id })}      className="group flex flex-col overflow-hidden rounded-box border border-line bg-card transition-shadow hover:shadow-[var(--shadow-md)]"
    >
      <div className="relative aspect-[4/5] overflow-hidden bg-line-soft">
        {cover ? (
          <img
            src={cover.url}
            alt={name}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-4xl" aria-hidden>
            🛍️
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className="line-clamp-2 text-sm font-medium text-ink">{name}</h3>
        {firstSku && <p className="text-xs text-ink-3">{firstSku.specName}</p>}
        <div className="mt-auto pt-2">
          <Price value={product.minPrice} />
        </div>
      </div>
    </Link>
  );
}
