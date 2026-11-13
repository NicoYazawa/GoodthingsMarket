import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { HealthController } from './health.controller.js';

@Module({ imports: [PrismaModule, AuthModule, CatalogModule], controllers: [HealthController] })
export class AppModule {}
