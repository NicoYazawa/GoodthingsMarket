import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { ErrorCodes, productListQuerySchema, type ProductListQuery, type ProductPublic } from '@gm/shared';
import { ProductRepository } from './product.repository.js';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductRepository) {}

  @Public()
  @Get()
  async list(@Query({ schema: productListQuerySchema }) q: ProductListQuery) {
    const { items, total } = await this.products.listBuyer(q);
    return { items, total, page: q.page, limit: q.limit };
  }

  @Public()
  @Get(':id')
  async detail(@Param('id') id: string): Promise<ProductPublic> {
    const p = await this.products.findBuyerDetail(id);
    if (!p) throw new NotFoundException({ code: ErrorCodes.PRODUCT_NOT_FOUND, message: 'Product not found' });
    return p;
  }
}
