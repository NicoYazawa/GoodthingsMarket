import { Module } from '@nestjs/common';
import { OrderStateMachine } from './order-state-machine.js';
import { OrdersService } from './orders.service.js';
import { OrdersController } from './orders.controller.js';

@Module({
  providers: [OrderStateMachine, OrdersService],
  controllers: [OrdersController],
  exports: [OrderStateMachine, OrdersService],
})
export class OrdersModule {}
