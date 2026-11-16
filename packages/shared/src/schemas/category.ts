import { z } from 'zod';
import { I18nTextSchema } from './common.js';

export const createCategorySchema = z.object({
  slug: z.string().min(1).max(50).regex(/^[a-z0-9-]+$/),
  nameI18n: I18nTextSchema,
  parentId: z.string().min(1).optional(),
  sort: z.number().int().min(0).default(0),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

// 显式重建无默认值变体：create 的 sort.default(0) 在 partial 后仍会填充，
// 使空 PATCH 被解析成 { sort: 0 } 绕过非空校验并静默改写
// parentId 为 nullable：null = 移回根级，缺省 = 不修改，空串被 min(1) 拒绝
export const updateCategorySchema = z
  .object({
    slug: z.string().min(1).max(50).regex(/^[a-z0-9-]+$/),
    nameI18n: I18nTextSchema,
    parentId: z.string().min(1).nullable().optional(),
    sort: z.number().int().min(0),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'empty update' });
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export interface CategoryNode {
  id: string;
  slug: string;
  nameI18n: { zh: string; en: string };
  sort: number;
  parentId: string | null;
  children: CategoryNode[];
}
