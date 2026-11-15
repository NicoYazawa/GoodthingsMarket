import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateOrderInput, OrderDetail } from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { OrderStateMachine } from './order-state-machine.js';
import { toOrderDetail } from './mappers.js';

const ORDER_CANCEL_MINUTES = 30;

function newOrderNo(): string {
  return `GM${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: OrderStateMachine,
  ) {}

  async create(userId: string, input: CreateOrderInput): Promise<OrderDetail> {
    const address = await this.prisma.address.findFirst({ where: { id: input.addressId, userId } });
    if (!address) {
      throw new NotFoundException({ code: ErrorCodes.ADDRESS_NOT_FOUND, message: 'Address not found' });
    }
    for (let attempt = 0; ; attempt += 1) {
      try {
        const order = await this.createOrderTransaction(userId, input, address);
        return toOrderDetail(order);
      } catch (e) {
        // 行为契约：orderNo 冲突重试一次（唯一可撞的是 orderNo 的 @unique）
        if ((e as { code?: string }).code === 'P2002' && attempt === 0) continue;
        throw e;
      }
    }
  }

  private async createOrderTransaction(
    userId: string,
    input: CreateOrderInput,
    address: NonNullable<Awaited<ReturnType<PrismaService['address']['findFirst']>>>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const skuIds = [...new Set(input.items.map((i) => i.skuId))];
      const skus = await tx.productSku.findMany({
        where: { id: { in: skuIds } },
        include: { product: { include: { images: { orderBy: { sort: 'asc' } } } } },
      });
      const byId = new Map(skus.map((s) => [s.id, s]));
      let total = 0;
      const itemData = input.items.map((i) => {
        const sku = byId.get(i.skuId);
        if (!sku || sku.product.status !== 'ON_SALE') {
          throw new BadRequestException({ code: ErrorCodes.SKU_UNAVAILABLE, message: `SKU ${i.skuId} unavailable` });
        }
        total += Number(sku.price) * i.quantity;
        return {
          skuId: sku.id,
          productId: sku.productId,
          productNameSnapshot: (sku.product.nameI18n as unknown as { zh: string }).zh,
          skuSpecSnapshot: sku.specName,
          priceSnapshot: sku.price,
          quantity: i.quantity,
          imageUrlSnapshot: sku.product.images[0]?.url ?? null,
        };
      });
      // 库存条件原子递减：不足即抛，事务回滚
      for (const i of input.items) {
        const res = await tx.productSku.updateMany({
          where: { id: i.skuId, stock: { gte: i.quantity } },
          data: { stock: { decrement: i.quantity } },
        });
        if (res.count !== 1) {
          throw new BadRequestException({ code: ErrorCodes.INSUFFICIENT_STOCK, message: `Insufficient stock for ${i.skuId}` });
        }
      }
      const created = await tx.order.create({
        data: {
          orderNo: newOrderNo(),
          userId,
          addressSnapshot: address as unknown as object,
          totalAmount: total,
          status: 'PENDING_PAYMENT',
          cancelDeadline: new Date(Date.now() + ORDER_CANCEL_MINUTES * 60_000),
          items: { create: itemData },
        },
        include: { items: true, history: true },
      });
      // 初始态 history 直接插入（transition 不接受同状态迁移；fromStatus 为 null 是创建而非迁移）
      await tx.orderStatusHistory.create({
        data: { orderId: created.id, fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'USER', note: 'order created' },
      });
      // 下单成功清理购物车对应条目
      await tx.cartItem.deleteMany({ where: { cart: { userId }, skuId: { in: skuIds } } });
      return tx.order.findUniqueOrThrow({ where: { id: created.id }, include: { items: true, history: true } });
    });
  }
}
