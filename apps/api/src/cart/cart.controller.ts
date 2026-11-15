import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req } from '@nestjs/common';
import type { AddItemInput, UpdateItemInput } from '@gm/shared';
import { addItemSchema, updateItemSchema } from '@gm/shared';
import type { Request } from 'express';
import { CartService } from './cart.service.js';

interface AuthedRequest extends Request {
  user: { id: string };
}

@Controller('cart')
export class CartController {
  constructor(private readonly cart: CartService) {}

  @Get()
  get(@Req() req: AuthedRequest) {
    return this.cart.getCart(req.user.id);
  }

  @Post('items')
  add(@Req() req: AuthedRequest, @Body({ schema: addItemSchema }) body: AddItemInput) {
    return this.cart.addItem(req.user.id, body);
  }

  @Patch('items/:id')
  update(@Req() req: AuthedRequest, @Param('id') id: string, @Body({ schema: updateItemSchema }) body: UpdateItemInput) {
    return this.cart.updateItem(req.user.id, id, body);
  }

  @Delete('items/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: AuthedRequest, @Param('id') id: string): Promise<void> {
    return this.cart.removeItem(req.user.id, id);
  }
}
