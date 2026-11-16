import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { AddressesModule } from './addresses/addresses.module.js';
import { CartModule } from './cart/cart.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { EventsModule } from './events/events.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { AssistantModule } from './assistant/assistant.module.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [PrismaModule, AuthModule, CatalogModule, AddressesModule, CartModule, OrdersModule, PaymentsModule, EventsModule, AnalyticsModule, AssistantModule],
  controllers: [HealthController],
})
export class AppModule {}
