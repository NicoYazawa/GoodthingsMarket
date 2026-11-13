import { Module } from '@nestjs/common';
import { CategoryRepository } from './category.repository.js';
import { ProductRepository } from './product.repository.js';
import { CategoriesService } from './categories.service.js';
import { ProductsService } from './products.service.js';
import { CategoriesController } from './categories.controller.js';
import { ProductsController } from './products.controller.js';
import { AdminCategoriesController } from './admin/admin-categories.controller.js';
import { AdminProductsController } from './admin/admin-products.controller.js';

@Module({
  providers: [CategoryRepository, ProductRepository, CategoriesService, ProductsService],
  controllers: [CategoriesController, ProductsController, AdminCategoriesController, AdminProductsController],
  exports: [CategoriesService, CategoryRepository, ProductRepository, ProductsService],
})
export class CatalogModule {}
