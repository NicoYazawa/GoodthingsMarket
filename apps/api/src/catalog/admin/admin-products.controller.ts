import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticationGuard } from '@nestjs/authentication';
import {
  adminListQuerySchema, createProductSchema, skuInputSchema, updateProductSchema,
  type AdminListQuery, type CreateProductInput, type SkuInput, type UpdateProductInput,
} from '@gm/shared';
import { AdminGuard } from '../../common/admin.guard.js';
import { ProductRepository } from '../product.repository.js';
import { ProductsService } from '../products.service.js';

@UseGuards(AuthenticationGuard, AdminGuard)
@Controller('admin/products')
export class AdminProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly repo: ProductRepository,
  ) {}

  @Get()
  async list(@Query({ schema: adminListQuerySchema }) q: AdminListQuery) {
    const { items, total } = await this.repo.listAdmin(q);
    return { items, total, page: q.page, limit: q.limit };
  }

  @Post()
  create(@Body({ schema: createProductSchema }) body: CreateProductInput) {
    return this.products.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: updateProductSchema }) body: UpdateProductInput) {
    return this.products.update(id, body);
  }

  @Post(':id/on-sale')
  @HttpCode(HttpStatus.OK)
  onSale(@Param('id') id: string) {
    return this.products.setStatus(id, 'ON_SALE');
  }

  @Post(':id/off-sale')
  @HttpCode(HttpStatus.OK)
  offSale(@Param('id') id: string) {
    return this.products.setStatus(id, 'OFF_SALE');
  }

  @Post(':id/skus')
  addSku(@Param('id') id: string, @Body({ schema: skuInputSchema }) body: SkuInput) {
    return this.products.addSku(id, body);
  }

  @Patch(':id/skus/:skuId')
  updateSku(@Param('id') id: string, @Param('skuId') skuId: string, @Body({ schema: skuInputSchema.partial() }) body: Partial<SkuInput>) {
    return this.products.updateSku(id, skuId, body);
  }

  @Delete(':id/skus/:skuId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeSku(@Param('id') id: string, @Param('skuId') skuId: string): Promise<void> {
    return this.products.removeSku(id, skuId);
  }
}
