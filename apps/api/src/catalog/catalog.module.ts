import { Module } from '@nestjs/common';
import { CategoryRepository } from './category.repository.js';
import { ProductRepository } from './product.repository.js';
import { CategoriesService } from './categories.service.js';
import { CategoriesController } from './categories.controller.js';
import { ProductsController } from './products.controller.js';
import { AdminCategoriesController } from './admin/admin-categories.controller.js';

@Module({
  providers: [CategoryRepository, ProductRepository, CategoriesService],
  controllers: [CategoriesController, ProductsController, AdminCategoriesController],
  exports: [CategoriesService, CategoryRepository, ProductRepository],
})
export class CatalogModule {}
