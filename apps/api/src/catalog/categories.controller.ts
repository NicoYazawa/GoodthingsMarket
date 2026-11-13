import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import type { CategoryNode } from '@gm/shared';
import { CategoriesService } from './categories.service.js';

@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Public()
  @Get()
  list(): Promise<CategoryNode[]> {
    return this.categories.listTree();
  }
}
