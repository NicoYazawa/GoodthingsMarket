import { Module } from '@nestjs/common';
import { OrderStateMachine } from './order-state-machine.js';
import { OrdersService } from './orders.service.js';
import { OrdersScheduler } from './orders.scheduler.js';
import { OrdersController } from './orders.controller.js';
import { AdminOrdersController } from './admin/admin-orders.controller.js';

@Module({
  providers: [OrderStateMachine, OrdersService, OrdersScheduler],
  controllers: [OrdersController, AdminOrdersController],
  exports: [OrderStateMachine, OrdersService],
})
export class OrdersModule {}
