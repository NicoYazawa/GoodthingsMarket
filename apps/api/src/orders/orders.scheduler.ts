import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrderStateMachine } from './order-state-machine.js';

const AUTO_COMPLETE_DAYS = 7;
const BATCH = 50;
const TICK_MS = 60_000;

@Injectable()
export class OrdersScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrdersScheduler.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: OrderStateMachine,
  ) {}

  // 环境裁定：@nestjs/schedule 安装受阻，用生命周期 + setInterval 实现分钟级扫描（行为等价）
  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    await this.cancelExpired();
    await this.autoComplete();
  }

  private async cancelExpired(): Promise<void> {
    const expired = await this.prisma.order.findMany({
      where: { status: 'PENDING_PAYMENT', cancelDeadline: { lte: new Date() } },
      include: { items: true },
      take: BATCH,
    });
    for (const order of expired) {
      try {
        await this.prisma.$transaction(async (tx) => {
          await this.stateMachine.transition(tx, order, 'CANCELLED', 'SYSTEM', 'timeout');
          for (const item of order.items) {
            await tx.productSku.update({
              where: { id: item.skuId },
              data: { stock: { increment: item.quantity } },
              select: { id: true },
            });
          }
        });
      } catch (e) {
        this.logger.error(`cancel expired order ${order.orderNo} failed: ${String(e)}`);
      }
    }
  }

  private async autoComplete(): Promise<void> {
    const cutoff = new Date(Date.now() - AUTO_COMPLETE_DAYS * 24 * 3600_000);
    const due = await this.prisma.order.findMany({
      where: { status: 'SHIPPED', shippedAt: { lte: cutoff } },
      take: BATCH,
    });
    for (const order of due) {
      try {
        await this.prisma.$transaction((tx) =>
          this.stateMachine.transition(tx, order, 'COMPLETED', 'SYSTEM', 'auto completed'),
        );
      } catch (e) {
        this.logger.error(`auto complete order ${order.orderNo} failed: ${String(e)}`);
      }
    }
  }
}
