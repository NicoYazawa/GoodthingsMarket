import { z } from 'zod';
import { I18nTextSchema } from './common.js';

export const createCategorySchema = z.object({
  slug: z.string().min(1).max(50).regex(/^[a-z0-9-]+$/),
  nameI18n: I18nTextSchema,
  parentId: z.string().optional(),
  sort: z.number().int().min(0).default(0),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = createCategorySchema.partial().refine(
  (v) => Object.keys(v).length > 0,
  { message: 'empty update' },
);
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export interface CategoryNode {
  id: string;
  slug: string;
  nameI18n: { zh: string; en: string };
  sort: number;
  children: CategoryNode[];
}
