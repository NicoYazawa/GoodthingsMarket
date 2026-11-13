import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthenticationGuard } from '@nestjs/authentication';
import type { CreateCategoryInput, UpdateCategoryInput } from '@gm/shared';
import { createCategorySchema, updateCategorySchema } from '@gm/shared';
import { AdminGuard } from '../../common/admin.guard.js';
import { CategoriesService } from '../categories.service.js';

@UseGuards(AuthenticationGuard, AdminGuard)
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Post()
  create(@Body({ schema: createCategorySchema }) body: CreateCategoryInput) {
    return this.categories.create(body);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body({ schema: updateCategorySchema }) body: UpdateCategoryInput) {
    return this.categories.update(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string): Promise<void> {
    return this.categories.remove(id);
  }
}
