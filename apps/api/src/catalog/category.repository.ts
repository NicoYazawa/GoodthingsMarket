import { Injectable } from '@nestjs/common';
import type { CreateCategoryInput, UpdateCategoryInput } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Category } from '../generated/prisma/client.js';

@Injectable()
export class CategoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(): Promise<Category[]> {
    return this.prisma.category.findMany({ orderBy: { sort: 'asc' } });
  }

  findById(id: string): Promise<Category | null> {
    return this.prisma.category.findUnique({ where: { id } });
  }

  create(data: CreateCategoryInput): Promise<Category> {
    return this.prisma.category.create({ data: { ...data, nameI18n: data.nameI18n as object } });
  }

  update(id: string, data: UpdateCategoryInput): Promise<Category> {
    return this.prisma.category.update({
      where: { id },
      data: { ...data, ...(data.nameI18n ? { nameI18n: data.nameI18n as object } : {}) },
    });
  }

  async deleteById(id: string): Promise<void> {
    await this.prisma.category.delete({ where: { id } });
  }

  countProducts(categoryId: string): Promise<number> {
    return this.prisma.product.count({ where: { categoryId } });
  }
}
