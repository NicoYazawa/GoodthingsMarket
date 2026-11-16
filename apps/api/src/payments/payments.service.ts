import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ErrorCodes, type CreatePaymentResult, type PaymentProviderName } from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaymentProviderRegistry } from './payment-provider.registry.js';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: PaymentProviderRegistry,
  ) {}

  /** 为待付款订单创建支付：校验归属/状态/截止时间 → 建 Payment → 调渠道拿 payUrl。 */
  async create(userId: string, orderId: string, provider: PaymentProviderName): Promise<CreatePaymentResult> {
    const order = await this.prisma.order.findFirst({ where: { id: orderId, userId } });
    if (!order) {
      throw new NotFoundException({ code: ErrorCodes.ORDER_NOT_FOUND, message: 'Order not found' });
    }
    const payable =
      order.status === 'PENDING_PAYMENT' &&
      (order.cancelDeadline === null || order.cancelDeadline.getTime() > Date.now());
    if (!payable) {
      throw new BadRequestException({ code: ErrorCodes.PAYMENT_ORDER_NOT_PAYABLE, message: 'Order not payable' });
    }

    // 渠道未配置 → 503（先于建 Payment，避免留下孤儿记录）
    const adapter = this.registry.get(provider);

    const payment = await this.prisma.payment.create({
      data: { orderId: order.id, provider, amount: order.totalAmount, status: 'PENDING' },
    });
    try {
      const { payUrl } = await adapter.create({
        paymentId: payment.id,
        orderId: order.id,
        orderNo: order.orderNo,
        amount: Number(order.totalAmount),
        subject: `好物集市订单 ${order.orderNo}`,
      });
      return { paymentId: payment.id, provider, payUrl };
    } catch (error) {
      // 渠道下单失败：标记 FAILED，避免留下永远 PENDING 的支付单
      await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } }).catch(() => undefined);
      throw error;
    }
  }
}
