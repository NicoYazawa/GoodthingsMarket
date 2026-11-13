import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CategoryNode, CreateCategoryInput, UpdateCategoryInput } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { CategoryRepository } from './category.repository.js';
import { toCategoryNode } from './mappers.js';
import type { Category } from '../generated/prisma/client.js';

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
    if (input.parentId && !(await this.repo.findById(input.parentId))) {
      throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Parent not found' });
    }
    return this.repo.create(input);
  }

  async update(id: string, input: UpdateCategoryInput): Promise<Category> {
    if (!(await this.repo.findById(id))) {
      throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Category not found' });
    }
    if (input.parentId && !(await this.repo.findById(input.parentId))) {
      throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Parent not found' });
    }
    return this.repo.update(id, input);
  }

  async remove(id: string): Promise<void> {
    if (!(await this.repo.findById(id))) {
      throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Category not found' });
    }
    if ((await this.repo.countProducts(id)) > 0) {
      throw new ConflictException({ code: ErrorCodes.CATEGORY_IN_USE, message: 'Category still has products' });
    }
    await this.repo.deleteById(id);
  }
}
