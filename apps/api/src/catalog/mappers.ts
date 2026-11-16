import type { CategoryNode, ProductListItem, SkuPublic } from '@gm/shared';
import type { Category, Product, ProductImage, ProductSku } from '../generated/prisma/client.js';

export function toCategoryNode(c: Category, children: CategoryNode[]): CategoryNode {
  return {
    id: c.id,
    slug: c.slug,
    nameI18n: c.nameI18n as unknown as { zh: string; en: string },
    sort: c.sort,
    parentId: c.parentId,
    children,
  };
}

type ProductWithRefs = Product & { images: ProductImage[]; skus: ProductSku[] };

export function toSkuPublic(s: ProductSku): SkuPublic {
  return { id: s.id, specName: s.specName, price: Number(s.price), stock: s.stock, skuCode: s.skuCode };
}

export function toProductListItem(p: ProductWithRefs): ProductListItem {
  const skus = p.skus.map(toSkuPublic);
  const prices = skus.map((s) => s.price);
  return {
    id: p.id,
    categoryId: p.categoryId,
    nameI18n: p.nameI18n as unknown as { zh: string; en: string },
    descriptionI18n: p.descriptionI18n as unknown as { zh: string; en: string },
    images: [...p.images].sort((a, b) => a.sort - b.sort).map((i) => ({ id: i.id, url: i.url, sort: i.sort })),
    skus,
    minPrice: prices.length ? Math.min(...prices) : 0,
    maxPrice: prices.length ? Math.max(...prices) : 0,
    createdAt: p.createdAt.toISOString(),
  };
}
