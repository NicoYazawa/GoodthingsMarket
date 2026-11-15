import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProductListItem } from '@gm/shared';

/** 主图 + 左侧竖排缩略图，点缩略图切换主图。 */
export function ImageGallery({ images, alt }: { images: ProductListItem['images']; alt: string }) {
  const { t } = useTranslation();
  const sorted = [...images].sort((a, b) => a.sort - b.sort);
  const [active, setActive] = useState(0);
  // 图片集变化（商品切换/缓存命中）时钳制索引，避免越界退化为占位图
  const safeIndex = Math.min(active, Math.max(0, sorted.length - 1));
  const current = sorted[safeIndex];

  return (
    <div className="flex gap-3">
      {sorted.length > 1 && (
        <div className="flex w-[68px] shrink-0 flex-col gap-2.5">
          {sorted.map((image, index) => (
            <button
              key={image.id}
              type="button"
              aria-label={t('pdp.thumbnail', { index: index + 1 })}
              aria-pressed={index === safeIndex}
              onClick={() => setActive(index)}
              className={`h-[84px] w-[68px] overflow-hidden rounded-card border-2 bg-card ${
                index === safeIndex ? 'border-brand' : 'border-transparent'
              }`}
            >
              <img src={image.url} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      <div className="min-w-0 flex-1 overflow-hidden rounded-box border border-line bg-card">
        {current ? (
          <img src={current.url} alt={alt} className="h-auto w-full" />
        ) : (
          <div className="flex aspect-[4/5] items-center justify-center text-5xl" aria-hidden>
            🛍️
          </div>
        )}
      </div>
    </div>
  );
}
