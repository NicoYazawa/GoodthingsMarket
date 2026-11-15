import { Body, Controller, Post, Req } from '@nestjs/common';
import type { CreateOrderInput } from '@gm/shared';
import { createOrderSchema } from '@gm/shared';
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
}
