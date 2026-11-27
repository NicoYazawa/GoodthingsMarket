import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ProductListItem } from '@gm/shared';

interface ImageGalleryProps {
  images: ProductListItem['images'];
  alt: string;
  /** 规格切换时传入的初始图片索引，与 SKU 顺序对应。 */
  initialIndex?: number;
}

/** 主图 + 左侧竖排缩略图；父级按规格重挂载时以 initialIndex 切换主图。 */
export function ImageGallery({ images, alt, initialIndex = 0 }: ImageGalleryProps) {
  const { t } = useTranslation();
  const sorted = [...images].sort((a, b) => a.sort - b.sort);
  // 钳制索引，避免图片集变化时越界退化为占位图
  const [active, setActive] = useState(() => Math.min(Math.max(initialIndex, 0), Math.max(0, sorted.length - 1)));
  const safeIndex = Math.min(active, Math.max(0, sorted.length - 1));
  const current = sorted[safeIndex];

  return (
    <div className="flex items-start gap-3 self-start">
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
      {/* 固定 4:5 比例并铺满，避免网格拉伸或浏览器缩放时图片下方留白 */}
      <div className="relative aspect-[4/5] min-w-0 flex-1 overflow-hidden rounded-box border border-line bg-card">
        {current ? (
          <img src={current.url} alt={alt} className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-5xl" aria-hidden>
            🛍️
          </div>
        )}
      </div>
    </div>
  );
}
