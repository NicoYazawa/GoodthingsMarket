import type { CategoryNode } from '@gm/shared';
import type { Category } from '../generated/prisma/client.js';

export function toCategoryNode(c: Category, children: CategoryNode[]): CategoryNode {
  return {
    id: c.id,
    slug: c.slug,
    nameI18n: c.nameI18n as unknown as { zh: string; en: string },
    sort: c.sort,
    children,
  };
}
