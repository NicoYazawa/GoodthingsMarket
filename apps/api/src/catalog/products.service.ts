import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateProductInput, ProductPublic, SkuInput, SkuPublic, UpdateProductInput } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import type { Product, ProductImage, ProductSku } from '../generated/prisma/client.js';
import { toProductListItem, toSkuPublic } from './mappers.js';

type ProductWithRefs = Product & { images: ProductImage[]; skus: ProductSku[] };

function assertSellable(skus: ProductSku[]): void {
  const valid = skus.length > 0 && skus.every((s) => Number(s.price) > 0);
  if (!valid) {
    throw new BadRequestException({ code: ErrorCodes.INVALID_STATE, message: 'SKU required with positive price' });
  }
}

function rethrowSkuCodeTaken(e: unknown): never {
  if ((e as { code?: string }).code === 'P2002') {
    throw new ConflictException({ code: ErrorCodes.SKU_CODE_TAKEN, message: 'SKU code already taken' });
  }
  throw e;
}

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: CreateProductInput): Promise<ProductPublic> {
    await this.requireCategory(input.categoryId);
    try {
      const p = await this.prisma.product.create({
        data: {
          categoryId: input.categoryId,
          nameI18n: input.nameI18n as object,
          descriptionI18n: input.descriptionI18n as object,
          status: input.status,
          images: { create: input.images },
          skus: { create: input.skus },
        },
        include: { images: true, skus: true },
      });
      return this.toPublic(p);
    } catch (e) {
      return rethrowSkuCodeTaken(e);
    }
  }

  async update(id: string, input: UpdateProductInput): Promise<ProductPublic> {
    await this.requireProduct(id);
    if (input.categoryId) await this.requireCategory(input.categoryId);
    const p = await this.prisma.$transaction(async (tx) => {
      if (input.skus) {
        await tx.productSku.deleteMany({ where: { productId: id } });
        await tx.productSku.createMany({ data: input.skus.map((s) => ({ ...s, productId: id })) });
      }
      if (input.images) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        await tx.productImage.createMany({ data: input.images.map((i) => ({ ...i, productId: id })) });
      }
      // 不变量与路径无关：任何把状态推到 ON_SALE 的写入都必须过有效 SKU 校验
      if (input.status === 'ON_SALE') {
        const skus = await tx.productSku.findMany({ where: { productId: id } });
        assertSellable(skus);
      }
      return tx.product.update({
        where: { id },
        data: {
          ...(input.categoryId ? { categoryId: input.categoryId } : {}),
          ...(input.nameI18n ? { nameI18n: input.nameI18n as object } : {}),
          ...(input.descriptionI18n ? { descriptionI18n: input.descriptionI18n as object } : {}),
          ...(input.status ? { status: input.status } : {}),
        },
        include: { images: true, skus: true },
      });
    });
    return this.toPublic(p);
  }

  async setStatus(id: string, status: 'ON_SALE' | 'OFF_SALE'): Promise<ProductPublic> {
    const p = await this.requireProduct(id);
    if (status === 'ON_SALE') assertSellable(p.skus);
    const updated = await this.prisma.product.update({ where: { id }, data: { status }, include: { images: true, skus: true } });
    return this.toPublic(updated);
  }

  async addSku(productId: string, input: SkuInput): Promise<SkuPublic> {
    await this.requireProduct(productId);
    try {
      return toSkuPublic(await this.prisma.productSku.create({ data: { ...input, productId } }));
    } catch (e) {
      return rethrowSkuCodeTaken(e);
    }
  }

  async updateSku(productId: string, skuId: string, input: Partial<SkuInput>): Promise<SkuPublic> {
    await this.requireSku(productId, skuId);
    try {
      return toSkuPublic(await this.prisma.productSku.update({ where: { id: skuId }, data: input }));
    } catch (e) {
      return rethrowSkuCodeTaken(e);
    }
  }

  async removeSku(productId: string, skuId: string): Promise<void> {
    const p = await this.requireProduct(productId);
    await this.requireSku(productId, skuId);
    if (p.skus.length <= 1) {
      throw new ConflictException({ code: ErrorCodes.LAST_SKU, message: 'Keep at least one SKU' });
    }
    await this.prisma.productSku.delete({ where: { id: skuId } });
  }

  private async requireProduct(id: string) {
    const p = await this.prisma.product.findUnique({ where: { id }, include: { skus: true } });
    if (!p) throw new NotFoundException({ code: ErrorCodes.PRODUCT_NOT_FOUND, message: 'Product not found' });
    return p;
  }

  private async requireCategory(id: string) {
    const c = await this.prisma.category.findUnique({ where: { id } });
    if (!c) throw new NotFoundException({ code: ErrorCodes.CATEGORY_NOT_FOUND, message: 'Category not found' });
  }

  private async requireSku(productId: string, skuId: string) {
    const s = await this.prisma.productSku.findFirst({ where: { id: skuId, productId } });
    if (!s) throw new NotFoundException({ code: ErrorCodes.SKU_NOT_FOUND, message: 'SKU not found' });
    return s;
  }

  private toPublic(p: ProductWithRefs): ProductPublic {
    return { ...toProductListItem(p), status: p.status };
  }
}
