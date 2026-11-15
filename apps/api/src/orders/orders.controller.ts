import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req } from '@nestjs/common';
import type { CreateOrderInput, OrderListQuery } from '@gm/shared';
import { createOrderSchema, orderListQuerySchema } from '@gm/shared';
import type { Request } from 'express';
import { OrdersService } from './orders.service.js';

interface AuthedRequest extends Request {
  user: { id: string };
}

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  create(@Req() req: AuthedRequest, @Body({ schema: createOrderSchema }) body: CreateOrderInput) {
    return this.orders.create(req.user.id, body);
  }

  @Get()
  list(@Req() req: AuthedRequest, @Query({ schema: orderListQuerySchema }) q: OrderListQuery) {
    return this.orders.list(req.user.id, q);
  }

  @Get(':id')
  detail(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.orders.detail(req.user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.orders.cancel(req.user.id, id);
  }

  @Post(':id/confirm-receipt')
  @HttpCode(HttpStatus.OK)
  confirmReceipt(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.orders.confirmReceipt(req.user.id, id);
  }
}
