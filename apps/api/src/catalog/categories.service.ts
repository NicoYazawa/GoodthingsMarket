import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CategoryNode, CreateCategoryInput, UpdateCategoryInput } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { CategoryRepository } from './category.repository.js';
import { toCategoryNode } from './mappers.js';
import type { Category } from '../generated/prisma/client.js';

function isPrismaCode(e: unknown, code: string): boolean {
  return (e as { code?: string }).code === code;
}

@Injectable()
export class CategoriesService {
  constructor(private readonly repo: CategoryRepository) {}

  async listTree(): Promise<CategoryNode[]> {
    const all = await this.repo.findAll();
    const byParent = new Map<string | null, Category[]>();
    for (const c of all) {
      const key = c.parentId ?? null;
      const list = byParent.get(key) ?? [];
      list.push(c);
      byParent.set(key, list);
    }
    const build = (parent: string | null): CategoryNode[] =>
      (byParent.get(parent) ?? []).map((c) => toCategoryNode(c, build(c.id)));
    return build(null);
  }

  async create(input: CreateCategoryInput): Promise<Category> {
    if (input.parentId) await this.requireParent(input.parentId, null);
    try {
      return await this.repo.create(input);
    } catch (e) {
      if (isPrismaCode(e, 'P2002')) {
        throw new ConflictException({ code: ErrorCodes.SLUG_TAKEN, message: 'Category slug already taken' });
      }
      throw e;
    }
  }

  async update(id: string, input: UpdateCategoryInput): Promise<Category> {
    if (!(await this.repo.findById(id))) {
      throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Category not found' });
    }
    if (input.parentId !== undefined && input.parentId !== null) {
      await this.requireParent(input.parentId, id);
    }
    try {
      return await this.repo.update(id, input);
    } catch (e) {
      if (isPrismaCode(e, 'P2002')) {
        throw new ConflictException({ code: ErrorCodes.SLUG_TAKEN, message: 'Category slug already taken' });
      }
      throw e;
    }
  }

  async remove(id: string): Promise<void> {
    if (!(await this.repo.findById(id))) {
      throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Category not found' });
    }
    if ((await this.repo.countProducts(id)) > 0) {
      throw new ConflictException({ code: ErrorCodes.CATEGORY_IN_USE, message: 'Category still has products' });
    }
    try {
      await this.repo.deleteById(id);
    } catch (e) {
      // 删除竞态：期间新挂商品触发 FK Restrict → 语义仍为「分类在用」
      if (isPrismaCode(e, 'P2003')) {
        throw new ConflictException({ code: ErrorCodes.CATEGORY_IN_USE, message: 'Category still has products' });
      }
      throw e;
    }
  }

  /** 父级必须存在，且不得把自身或后代设为父级（成环会让子树从树中静默消失）。 */
  private async requireParent(parentId: string, selfId: string | null): Promise<void> {
    const parent = await this.repo.findById(parentId);
    if (!parent) {
      throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Parent not found' });
    }
    if (selfId === null) return;
    if (parentId === selfId) {
      throw new BadRequestException({ code: ErrorCodes.INVALID_STATE, message: 'Category cannot be its own parent' });
    }
    const seen = new Set<string>();
    let cursor: string | null = parent.parentId;
    while (cursor !== null) {
      if (cursor === selfId) {
        throw new BadRequestException({ code: ErrorCodes.INVALID_STATE, message: 'Parent cycle detected' });
      }
      if (seen.has(cursor)) break; // 数据层已有环（脏数据），不再上行，防死循环
      seen.add(cursor);
      const next: Category | null = await this.repo.findById(cursor);
      cursor = next ? next.parentId : null;
    }
  }
}
