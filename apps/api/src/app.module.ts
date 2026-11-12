import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { HealthController } from './health.controller.js';

@Module({ imports: [PrismaModule, AuthModule], controllers: [HealthController] })
export class AppModule {}
