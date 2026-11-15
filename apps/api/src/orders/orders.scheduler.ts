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
  private running = false; // 重入保护：上一轮未跑完不叠跑

  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: OrderStateMachine,
  ) {}

  // 环境裁定：@nestjs/schedule 安装受阻，用生命周期 + setInterval 实现分钟级扫描（行为等价）
  onModuleInit(): void {
    // 批级失败必须被吞掉记录：interval 丢弃的 Promise 若 reject 会击穿进程
    this.timer = setInterval(() => {
      void this.tick().catch((e) => this.logger.error(`tick failed: ${String(e)}`));
    }, TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.running) return; // 上一轮未跑完不叠跑
    this.running = true;
    try {
      await this.cancelExpired();
      await this.autoComplete();
    } finally {
      this.running = false;
    }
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
            // updateMany 容忍 SKU 行已被硬删（家务扫描必须有前进性，不为缺失行卡死整单）
            await tx.productSku.updateMany({
              where: { id: item.skuId },
              data: { stock: { increment: item.quantity } },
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
