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

/** 管理端列表条目：在列表项上带 status（状态徽标/上下架按钮需要） */
export type AdminProductListItem = ProductListItem & { status: 'DRAFT' | 'ON_SALE' | 'OFF_SALE' };

export const skuInputSchema = z.object({
  specName: z.string().min(1).max(100),
  price: z.number().positive(),
  stock: z.number().int().min(0),
  skuCode: z.string().min(1).max(50),
});
export type SkuInput = z.infer<typeof skuInputSchema>;

/** update 路径：带 id 表示更新既有 SKU（id 保持稳定，购物车引用不失效），不带 id 则新建 */
export const skuInputWithIdSchema = skuInputSchema.extend({ id: z.string().optional() });
export type SkuInputWithId = z.infer<typeof skuInputWithIdSchema>;

export const imageInputSchema = z.object({
  url: z.string().url().max(500),
  sort: z.number().int().min(0).default(0),
});

export const createProductSchema = z.object({
  categoryId: z.string(),
  nameI18n: I18nTextSchema,
  descriptionI18n: I18nTextSchema,
  status: z.enum(['DRAFT', 'ON_SALE', 'OFF_SALE']).default('DRAFT'),
  images: z.array(imageInputSchema).default([]),
  skus: z.array(skuInputSchema).min(1),
});
export type CreateProductInput = z.infer<typeof createProductSchema>;

// 无默认值变体再 partial（与 updateCategorySchema 同因：default 在 partial 后仍填充）
const productPatchBase = z.object({
  categoryId: z.string(),
  nameI18n: I18nTextSchema,
  descriptionI18n: I18nTextSchema,
  status: z.enum(['DRAFT', 'ON_SALE', 'OFF_SALE']),
  images: z.array(imageInputSchema),
  skus: z.array(skuInputWithIdSchema).min(1),
});
export const updateProductSchema = productPatchBase
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

// 注意：不能对 refine 后的 productListQuerySchema 调 .extend()（Zod 4 会丢方法）——
// 从同一基对象重建再 refine（Task 5 复审预警）
const listQueryBase = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  search: z.string().max(100).optional(),
  categoryId: z.string().optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  sort: z.enum(['newest', 'price_asc', 'price_desc']).default('newest'),
});
const rangeCheck = (v: { minPrice?: number; maxPrice?: number }) =>
  v.minPrice === undefined || v.maxPrice === undefined || v.minPrice <= v.maxPrice;

export const adminListQuerySchema = listQueryBase
  .extend({ status: z.enum(['DRAFT', 'ON_SALE', 'OFF_SALE']).optional() })
  .refine(rangeCheck, { message: 'minPrice must be <= maxPrice', path: ['minPrice'] });
export type AdminListQuery = z.infer<typeof adminListQuerySchema>;
