import { z } from 'zod';
import { I18nTextSchema } from './common.js';

export const productListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
    search: z.string().max(100).optional(),
    categoryId: z.string().optional(),
    minPrice: z.coerce.number().min(0).optional(),
    maxPrice: z.coerce.number().min(0).optional(),
    sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
  })
  .refine((v) => v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice, {
    message: 'minPrice must be <= maxPrice',
    path: ['minPrice'],
  });
export type ProductListQuery = z.infer<typeof productListQuerySchema>;

export const skuPublicSchema = z.object({
  id: z.string(),
  specName: z.string(),
  price: z.number(),
  stock: z.number().int(),
  skuCode: z.string(),
});
export type SkuPublic = z.infer<typeof skuPublicSchema>;

export const productListItemSchema = z.object({
  id: z.string(),
  categoryId: z.string(),
  nameI18n: I18nTextSchema,
  descriptionI18n: I18nTextSchema,
  images: z.array(z.object({ id: z.string(), url: z.string(), sort: z.number() })),
  skus: z.array(skuPublicSchema),
  minPrice: z.number(),
  maxPrice: z.number(),
  createdAt: z.string(),
});
export type ProductListItem = z.infer<typeof productListItemSchema>;

export interface ProductPublic extends ProductListItem {
  status: 'DRAFT' | 'ON_SALE' | 'OFF_SALE';
}
