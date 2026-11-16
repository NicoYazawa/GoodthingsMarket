import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthenticationGuard } from '@nestjs/authentication';
import type { AdminOrderListQuery, ShipOrderInput } from '@gm/shared';
import { adminOrderListQuerySchema, shipOrderSchema } from '@gm/shared';
import { AdminGuard } from '../../common/admin.guard.js';
import { OrdersService } from '../orders.service.js';

@UseGuards(AuthenticationGuard, AdminGuard)
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  list(@Query({ schema: adminOrderListQuerySchema }) query: AdminOrderListQuery) {
    return this.orders.listAll(query);
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.orders.detailForAdmin(id);
  }

  @Post(':id/ship')
  @HttpCode(HttpStatus.OK)
  ship(@Param('id') id: string, @Body({ schema: shipOrderSchema }) body: ShipOrderInput) {
    return this.orders.ship(id, body);
  }
}
