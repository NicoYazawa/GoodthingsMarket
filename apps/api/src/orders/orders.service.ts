import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AdminOrderDetail,
  AdminOrderListItem,
  AdminOrderListQuery,
  CreateOrderInput,
  OrderDetail,
  OrderListItem,
  OrderListQuery,
  ShipOrderInput,
} from '@gm/shared';
import { ErrorCodes } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { toSafeAddressSnapshot } from '../common/pii.js';
import { OrderStateMachine } from './order-state-machine.js';
import { toAdminOrderDetail, toAdminOrderListItem, toOrderDetail, toOrderListItem, type OrderFull } from './mappers.js';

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
          addressSnapshot: toSafeAddressSnapshot(address) as unknown as object,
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

  async list(
    userId: string,
    q: OrderListQuery,
  ): Promise<{ items: OrderListItem[]; total: number; page: number; limit: number }> {
    const where = { userId, ...(q.status ? { status: q.status } : {}) };
    const total = await this.prisma.order.count({ where });
    const rows = await this.prisma.order.findMany({
      where,
      include: { items: true, history: true },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.limit,
      take: q.limit,
    });
    return { items: rows.map(toOrderListItem), total, page: q.page, limit: q.limit };
  }

  async detail(userId: string, orderId: string): Promise<OrderDetail> {
    return toOrderDetail(await this.requireOwnOrder(userId, orderId));
  }

  async cancel(userId: string, orderId: string): Promise<OrderDetail> {
    const order = await this.requireOwnOrder(userId, orderId);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.stateMachine.transition(tx, order, 'CANCELLED', 'USER', 'user cancelled');
      // 回滚库存（OrderItem 快照持有 skuId 与数量）；updateMany 容忍 SKU 行已被硬删
      for (const item of order.items) {
        await tx.productSku.updateMany({
          where: { id: item.skuId },
          data: { stock: { increment: item.quantity } },
        });
      }
      return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, history: true } });
    });
    return toOrderDetail(updated);
  }

  async confirmReceipt(userId: string, orderId: string): Promise<OrderDetail> {
    const order = await this.requireOwnOrder(userId, orderId);
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.stateMachine.transition(tx, order, 'COMPLETED', 'USER', 'confirmed receipt');
      return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, history: true } });
    });
    return toOrderDetail(updated);
  }

  // ---------- 管理端 ----------

  async listAll(q: AdminOrderListQuery): Promise<{ items: AdminOrderListItem[]; total: number; page: number; limit: number }> {
    const where = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.orderNo ? { orderNo: { contains: q.orderNo } } : {}),
    };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        include: { items: true, history: true, user: true },
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
    ]);
    return { items: rows.map(toAdminOrderListItem), total, page: q.page, limit: q.limit };
  }

  async detailForAdmin(orderId: string): Promise<AdminOrderDetail> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, history: true, user: true },
    });
    if (!order) {
      throw new NotFoundException({ code: ErrorCodes.ORDER_NOT_FOUND, message: 'Order not found' });
    }
    return toAdminOrderDetail(order);
  }

  /** 发货：仅 PAID → SHIPPED；同一事务内写物流字段与状态历史。 */
  async ship(orderId: string, input: ShipOrderInput): Promise<AdminOrderDetail> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, history: true },
    });
    if (!order) {
      throw new NotFoundException({ code: ErrorCodes.ORDER_NOT_FOUND, message: 'Order not found' });
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.stateMachine.transition(
        tx,
        order,
        'SHIPPED',
        'ADMIN',
        `shipped${input.carrier ? ` via ${input.carrier}` : ''} ${input.trackingNo}`,
      );
      await tx.order.update({
        where: { id: orderId },
        data: { trackingNo: input.trackingNo, carrier: input.carrier ?? null },
      });
      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { items: true, history: true, user: true },
      });
    });
    return toAdminOrderDetail(updated);
  }

  private async requireOwnOrder(userId: string, orderId: string): Promise<OrderFull> {    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { items: true, history: true },
    });
    if (!order) {
      throw new NotFoundException({ code: ErrorCodes.ORDER_NOT_FOUND, message: 'Order not found' });
    }
    return order;
  }
}
