import { Injectable } from '@nestjs/common';
import type {
  AnalyticsDashboard,
  CategorySales,
  FunnelStage,
  LowStockItem,
  PaymentChannelStat,
  ProductRankItem,
  TopQuery,
  TrendPoint,
} from '@gm/shared';
import { PrismaService } from '../prisma/prisma.service.js';

const PAID_STATUSES = ['PAID', 'SHIPPED', 'COMPLETED'] as const;

function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setUTCHours(0, 0, 0, 0);
  return copy;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 3600_000);
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(days: number): Promise<AnalyticsDashboard> {
    const now = new Date();
    const today = startOfDay(now);
    const yesterday = addDays(today, -1);
    const rangeStart = addDays(today, -(days - 1));
    const lowStockThreshold = Number(process.env.LOW_STOCK_THRESHOLD ?? 10);

    const [
      kpis,
      trend,
      categorySales,
      paymentChannels,
      search,
      products,
      funnel,
      users,
    ] = await Promise.all([
      this.kpis(today, yesterday),
      this.trend(rangeStart, days),
      this.categorySales(rangeStart),
      this.paymentChannels(rangeStart),
      this.search(rangeStart),
      this.productsAnalytics(rangeStart, lowStockThreshold),
      this.funnel(rangeStart),
      this.users(rangeStart),
    ]);

    return { days: days === 30 ? 30 : 7, kpis, trend, categorySales, paymentChannels, search, products, funnel, users };
  }

  private async kpis(today: Date, yesterday: Date) {
    const tomorrow = addDays(today, 1);
    const [
      todayOrders,
      yesterdayOrders,
      todayPaid,
      yesterdayPaid,
      totalUsers,
      aiToday,
      aiYesterday,
      todayRevenue,
      yesterdayRevenue,
    ] = await Promise.all([
      this.prisma.order.findMany({ where: { createdAt: { gte: today, lt: tomorrow } }, select: { id: true } }),
      this.prisma.order.findMany({ where: { createdAt: { gte: yesterday, lt: today } }, select: { id: true } }),
      this.prisma.order.findMany({
        where: { status: { in: [...PAID_STATUSES] }, paidAt: { gte: today, lt: tomorrow } },
        select: { id: true, totalAmount: true },
      }),
      this.prisma.order.findMany({
        where: { status: { in: [...PAID_STATUSES] }, paidAt: { gte: yesterday, lt: today } },
        select: { id: true, totalAmount: true },
      }),
      this.prisma.user.count(),
      this.prisma.analyticsEvent.count({ where: { type: 'AI_QUERY', createdAt: { gte: today, lt: tomorrow } } }),
      this.prisma.analyticsEvent.count({ where: { type: 'AI_QUERY', createdAt: { gte: yesterday, lt: today } } }),
      this.prisma.order.aggregate({
        where: { status: { in: [...PAID_STATUSES] }, paidAt: { gte: today, lt: tomorrow } },
        _sum: { totalAmount: true },
      }),
      this.prisma.order.aggregate({
        where: { status: { in: [...PAID_STATUSES] }, paidAt: { gte: yesterday, lt: today } },
        _sum: { totalAmount: true },
      }),
    ]);

    const conversion = (paid: number, orders: number) => (orders === 0 ? 0 : Math.round((paid / orders) * 1000) / 10);
    return {
      gmvToday: Number(todayRevenue._sum.totalAmount ?? 0),
      gmvYesterday: Number(yesterdayRevenue._sum.totalAmount ?? 0),
      ordersToday: todayOrders.length,
      ordersYesterday: yesterdayOrders.length,
      paidConversionToday: conversion(todayPaid.length, todayOrders.length),
      paidConversionYesterday: conversion(yesterdayPaid.length, yesterdayOrders.length),
      totalUsers,
      aiQueriesToday: aiToday,
      aiQueriesYesterday: aiYesterday,
    };
  }

  /** 按天聚合订单创建量与已支付 GMV（range 内补零）。 */
  private async trend(rangeStart: Date, days: number): Promise<TrendPoint[]> {
    const rows = await this.prisma.$queryRaw<Array<{ day: Date; gmv: number; orders: number }>>`
      SELECT date_trunc('day', "createdAt") AS day,
             COALESCE(SUM(CASE WHEN "status" IN ('PAID','SHIPPED','COMPLETED') THEN "totalAmount" ELSE 0 END), 0)::float AS gmv,
             COUNT(*)::int AS orders
      FROM "Order"
      WHERE "createdAt" >= ${rangeStart}
      GROUP BY 1 ORDER BY 1`;
    const byDay = new Map(rows.map((row) => [dayKey(row.day), row]));
    const points: TrendPoint[] = [];
    for (let offset = 0; offset < days; offset += 1) {
      const key = dayKey(addDays(startOfDay(new Date()), -offset));
      const row = byDay.get(key);
      const gmv = row ? Number(row.gmv) : 0;
      const orders = row ? Number(row.orders) : 0;
      points.push({ date: key, gmv, orders, aov: orders === 0 ? 0 : Math.round((gmv / orders) * 100) / 100 });
    }
    return points.sort((a, b) => a.date.localeCompare(b.date));
  }

  private async categorySales(rangeStart: Date): Promise<CategorySales[]> {
    const rows = await this.prisma.$queryRaw<Array<{ name: string; value: number }>>`
      SELECT COALESCE(c."nameI18n"->>'zh', c."nameI18n"->>'en', '未分类') AS name,
             SUM(oi."priceSnapshot" * oi."quantity")::float AS value
      FROM "OrderItem" oi
      JOIN "Order" o ON o.id = oi."orderId"
      JOIN "Product" p ON p.id = oi."productId"
      LEFT JOIN "Category" c ON c.id = p."categoryId"
      WHERE o."paidAt" >= ${rangeStart} AND o."status" IN ('PAID','SHIPPED','COMPLETED')
      GROUP BY 1 ORDER BY value DESC`;
    return rows.map((row) => ({ name: row.name, value: Math.round(Number(row.value) * 100) / 100 }));
  }

  private async paymentChannels(rangeStart: Date): Promise<PaymentChannelStat[]> {
    const rows = await this.prisma.payment.groupBy({
      by: ['provider'],
      where: { status: 'SUCCESS', createdAt: { gte: rangeStart } },
      _count: { _all: true },
      _sum: { amount: true },
    });
    return rows.map((row) => ({
      channel: row.provider,
      count: row._count._all,
      amount: Number(row._sum.amount ?? 0),
    }));
  }

  private async search(rangeStart: Date): Promise<AnalyticsDashboard['search']> {
    const [standardCount, aiCount, standardClicks, aiClicks, topRows, aiClickRows, zeroRows] = await Promise.all([
      this.prisma.analyticsEvent.count({ where: { type: 'SEARCH', createdAt: { gte: rangeStart } } }),
      this.prisma.analyticsEvent.count({ where: { type: 'AI_QUERY', createdAt: { gte: rangeStart } } }),
      this.prisma.analyticsEvent.count({
        where: { type: 'PRODUCT_CLICK', source: 'STANDARD', createdAt: { gte: rangeStart } },
      }),
      this.prisma.analyticsEvent.count({
        where: { type: 'PRODUCT_CLICK', source: 'AI_ASSISTANT', createdAt: { gte: rangeStart } },
      }),
      this.prisma.analyticsEvent.groupBy({
        by: ['query'],
        where: { type: 'SEARCH', query: { not: null }, createdAt: { gte: rangeStart } },
        _count: { _all: true },
        orderBy: { _count: { query: 'desc' } },
        take: 10,
      }),
      this.prisma.analyticsEvent.groupBy({
        by: ['productId'],
        where: { type: 'PRODUCT_CLICK', source: 'AI_ASSISTANT', productId: { not: null }, createdAt: { gte: rangeStart } },
        _count: { _all: true },
        orderBy: { _count: { productId: 'desc' } },
        take: 10,
      }),
      this.prisma.analyticsEvent.findMany({
        where: { type: 'SEARCH', createdAt: { gte: rangeStart }, metadata: { path: ['resultCount'], equals: 0 } },
        select: { query: true },
        take: 20,
      }),
    ]);

    const productIds = aiClickRows.map((row) => row.productId).filter((id): id is string => id !== null);
    const names = await this.productNames(productIds);
    return {
      standardCount,
      aiCount,
      standardClicks,
      aiClicks,
      topQueries: topRows
        .filter((row) => row.query)
        .map((row) => ({ query: row.query as string, count: row._count._all }) as TopQuery),
      aiTopProducts: aiClickRows
        .filter((row) => row.productId)
        .map((row) => ({
          productId: row.productId as string,
          name: names.get(row.productId as string) ?? row.productId ?? '',
          value: row._count._all,
        }) as ProductRankItem),
      zeroResultQueries: [...new Set(zeroRows.map((row) => row.query).filter((query): query is string => Boolean(query)))],
    };
  }

  private async productsAnalytics(rangeStart: Date, lowStockThreshold: number): Promise<AnalyticsDashboard['products']> {
    const [soldRows, viewedRows, lowStockRows, zeroSales] = await Promise.all([
      this.prisma.$queryRaw<Array<{ productId: string; name: string; quantity: number }>>`
        SELECT oi."productId" AS "productId", MAX(oi."productNameSnapshot") AS name, SUM(oi."quantity")::int AS quantity
        FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
        WHERE o."createdAt" >= ${rangeStart} AND o."status" IN ('PAID','SHIPPED','COMPLETED')
        GROUP BY oi."productId" ORDER BY quantity DESC LIMIT 10`,
      this.prisma.analyticsEvent.groupBy({
        by: ['productId'],
        where: { type: 'PRODUCT_VIEW', productId: { not: null }, createdAt: { gte: rangeStart } },
        _count: { _all: true },
        orderBy: { _count: { productId: 'desc' } },
        take: 10,
      }),
      this.prisma.productSku.findMany({
        where: { stock: { lt: lowStockThreshold }, product: { status: 'ON_SALE' } },
        select: { id: true, specName: true, stock: true, product: { select: { nameI18n: true } } },
        orderBy: { stock: 'asc' },
        take: 20,
      }),
      this.prisma.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*)::int AS count FROM "Product" p
        WHERE p."status" = 'ON_SALE'
          AND NOT EXISTS (SELECT 1 FROM "OrderItem" oi WHERE oi."productId" = p.id)`,
    ]);

    const viewedIds = viewedRows.map((row) => row.productId).filter((id): id is string => id !== null);
    const names = await this.productNames(viewedIds);
    const pickName = (value: unknown): string => {
      if (value && typeof value === 'object' && 'zh' in value) return String((value as { zh?: string }).zh ?? '');
      return '';
    };

    const lowStock: LowStockItem[] = lowStockRows.map((row) => ({
      skuId: row.id,
      productName: pickName(row.product.nameI18n),
      specName: row.specName,
      stock: row.stock,
    }));

    return {
      topSold: soldRows.map((row) => ({ productId: row.productId, name: row.name, value: Number(row.quantity) })),
      topViewed: viewedRows
        .filter((row) => row.productId)
        .map((row) => ({
          productId: row.productId as string,
          name: names.get(row.productId as string) ?? row.productId ?? '',
          value: row._count._all,
        })),
      lowStock,
      zeroSalesCount: Number(zeroSales[0]?.count ?? 0),
    };
  }

  private async funnel(rangeStart: Date): Promise<FunnelStage[]> {
    const [views, carts, orders, paid] = await Promise.all([
      this.prisma.analyticsEvent.count({ where: { type: 'PRODUCT_VIEW', createdAt: { gte: rangeStart } } }),
      this.prisma.analyticsEvent.count({ where: { type: 'ADD_TO_CART', createdAt: { gte: rangeStart } } }),
      this.prisma.order.count({ where: { createdAt: { gte: rangeStart } } }),
      this.prisma.order.count({ where: { status: { in: [...PAID_STATUSES] }, paidAt: { gte: rangeStart } } }),
    ]);
    return [
      { stage: 'PRODUCT_VIEW', count: views },
      { stage: 'ADD_TO_CART', count: carts },
      { stage: 'ORDER_CREATED', count: orders },
      { stage: 'PAID', count: paid },
    ];
  }

  private async users(rangeStart: Date): Promise<AnalyticsDashboard['users']> {
    const [registrationRows, orders, userCount] = await Promise.all([
      this.prisma.$queryRaw<Array<{ day: Date; count: number }>>`
        SELECT date_trunc('day', "createdAt") AS day, COUNT(*)::int AS count
        FROM "User" WHERE "createdAt" >= ${rangeStart} GROUP BY 1 ORDER BY 1`,
      this.prisma.order.findMany({
        where: { createdAt: { gte: rangeStart } },
        select: { userId: true, createdAt: true, totalAmount: true },
      }),
      this.prisma.user.count(),
    ]);

    const ordersByUser = new Map<string, { count: number; earliest: Date }>();
    for (const order of orders) {
      const current = ordersByUser.get(order.userId);
      if (!current) ordersByUser.set(order.userId, { count: 1, earliest: order.createdAt });
      else {
        current.count += 1;
        if (order.createdAt < current.earliest) current.earliest = order.createdAt;
      }
    }
    const firstOrderRows = await this.prisma.order.groupBy({
      by: ['userId'],
      _min: { createdAt: true },
    });
    const firstOrderByUser = new Map(firstOrderRows.map((row) => [row.userId, row._min.createdAt]));

    let newUsers = 0;
    let returningUsers = 0;
    for (const userId of ordersByUser.keys()) {
      const firstOrder = firstOrderByUser.get(userId);
      if (firstOrder && firstOrder < rangeStart) returningUsers += 1;
      else newUsers += 1;
    }
    const repeatUsers = [...ordersByUser.values()].filter((entry) => entry.count >= 2).length;
    const usersWithOrders = ordersByUser.size;
    const totalOrders = orders.length;

    return {
      registrations: registrationRows.map((row) => ({ date: dayKey(row.day), count: Number(row.count) })),
      newVsReturning: { newUsers, returningUsers },
      repeatRate: usersWithOrders === 0 ? 0 : Math.round((repeatUsers / usersWithOrders) * 1000) / 10,
      avgOrdersPerUser: usersWithOrders === 0 ? 0 : Math.round((totalOrders / usersWithOrders) * 100) / 100,
    };
  }

  private async productNames(productIds: string[]): Promise<Map<string, string>> {
    if (productIds.length === 0) return new Map();
    const rows = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, nameI18n: true },
    });
    return new Map(
      rows.map((row) => {
        const name = row.nameI18n as { zh?: string; en?: string };
        return [row.id, name.zh ?? name.en ?? row.id];
      }),
    );
  }
}
