import { Module } from '@nestjs/common';
import { CategoryRepository } from './category.repository.js';
import { CategoriesService } from './categories.service.js';
import { CategoriesController } from './categories.controller.js';
import { AdminCategoriesController } from './admin/admin-categories.controller.js';

@Module({
  providers: [CategoryRepository, CategoriesService],
  controllers: [CategoriesController, AdminCategoriesController],
  exports: [CategoriesService, CategoryRepository],
})
export class CatalogModule {}
