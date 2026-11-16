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
const BEIJING_OFFSET_MS = 8 * 3600_000;

/** 业务日（北京时间）的 00:00 对应的 UTC 时刻。 */
function beijingDayStart(date: Date): Date {
  const beijing = new Date(date.getTime() + BEIJING_OFFSET_MS);
  const dayStartUtc = Date.UTC(beijing.getUTCFullYear(), beijing.getUTCMonth(), beijing.getUTCDate());
  return new Date(dayStartUtc - BEIJING_OFFSET_MS);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 3600_000);
}

/** 北京时间的日期键（YYYY-MM-DD）。 */
function dayKey(date: Date): string {
  return new Date(date.getTime() + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
}

function lowStockThreshold(): number {
  const parsed = Number(process.env.LOW_STOCK_THRESHOLD ?? 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10;
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(days: 7 | 30): Promise<AnalyticsDashboard> {
    const now = new Date();
    const todayStart = beijingDayStart(now);
    const todayEnd = addDays(todayStart, 1);
    const yesterdayStart = addDays(todayStart, -1);
    const rangeStart = addDays(todayStart, -(days - 1));

    const [kpis, trend, categorySales, paymentChannels, search, products, funnel, users] = await Promise.all([
      this.kpis(todayStart, todayEnd, yesterdayStart),
      this.trend(rangeStart, days),
      this.categorySales(rangeStart),
      this.paymentChannels(rangeStart),
      this.searchAnalytics(rangeStart),
      this.productsAnalytics(rangeStart, lowStockThreshold()),
      this.funnel(rangeStart),
      this.users(rangeStart, days),
    ]);

    return { days, kpis, trend, categorySales, paymentChannels, search, products, funnel, users };
  }

  private async kpis(todayStart: Date, todayEnd: Date, yesterdayStart: Date) {
    const [todayOrders, yesterdayOrders, totalUsers, aiToday, aiYesterday, todayRevenue, yesterdayRevenue] =
      await Promise.all([
        this.prisma.order.findMany({ where: { createdAt: { gte: todayStart, lt: todayEnd } }, select: { id: true, status: true } }),
        this.prisma.order.findMany({ where: { createdAt: { gte: yesterdayStart, lt: todayStart } }, select: { id: true, status: true } }),
        this.prisma.user.count(),
        this.prisma.analyticsEvent.count({ where: { type: 'AI_QUERY', createdAt: { gte: todayStart, lt: todayEnd } } }),
        this.prisma.analyticsEvent.count({ where: { type: 'AI_QUERY', createdAt: { gte: yesterdayStart, lt: todayStart } } }),
        this.prisma.order.aggregate({
          where: { status: { in: [...PAID_STATUSES] }, paidAt: { gte: todayStart, lt: todayEnd } },
          _sum: { totalAmount: true },
        }),
        this.prisma.order.aggregate({
          where: { status: { in: [...PAID_STATUSES] }, paidAt: { gte: yesterdayStart, lt: todayStart } },
          _sum: { totalAmount: true },
        }),
      ]);

    // 支付转化率：当日创建的订单中最终已支付的比例（同一 cohort，避免分子分母口径不一致）
    const paidOfTodayCreated = todayOrders.filter((order) => (PAID_STATUSES as readonly string[]).includes(order.status)).length;
    const paidOfYesterdayCreated = yesterdayOrders.filter((order) => (PAID_STATUSES as readonly string[]).includes(order.status)).length;
    const rate = (paid: number, total: number) => (total === 0 ? 0 : Math.round((paid / total) * 1000) / 10);

    return {
      gmvToday: Number(todayRevenue._sum.totalAmount ?? 0),
      gmvYesterday: Number(yesterdayRevenue._sum.totalAmount ?? 0),
      ordersToday: todayOrders.length,
      ordersYesterday: yesterdayOrders.length,
      paidConversionToday: rate(paidOfTodayCreated, todayOrders.length),
      paidConversionYesterday: rate(paidOfYesterdayCreated, yesterdayOrders.length),
      totalUsers,
      aiQueriesToday: aiToday,
      aiQueriesYesterday: aiYesterday,
    };
  }

  /** 销售趋势：以「支付日」为口径（GMV/订单/AOV 同 cohort），按北京日聚合并补零。 */
  private async trend(rangeStart: Date, days: number): Promise<TrendPoint[]> {
    const rows = await this.prisma.$queryRaw<Array<{ day: Date; gmv: number; orders: number }>>`
      SELECT date_trunc('day', ("paidAt" + interval '8 hours')) AS day,
             COALESCE(SUM("totalAmount"), 0)::float AS gmv,
             COUNT(*)::int AS orders
      FROM "Order"
      WHERE "paidAt" >= ${rangeStart} AND "status" IN ('PAID','SHIPPED','COMPLETED')
      GROUP BY 1 ORDER BY 1`;
    const byDay = new Map(rows.map((row) => [dayKey(row.day), row]));
    const points: TrendPoint[] = [];
    for (let offset = 0; offset < days; offset += 1) {
      const start = addDays(beijingDayStart(new Date()), -offset);
      const key = dayKey(start);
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
    return rows.map((row) => ({ channel: row.provider, count: row._count._all, amount: Number(row._sum.amount ?? 0) }));
  }

  private async searchAnalytics(rangeStart: Date): Promise<AnalyticsDashboard['search']> {
    const [standardCount, aiCount, standardClicks, aiClicks, topRows, aiClickRows, zeroRows] = await Promise.all([
      this.prisma.analyticsEvent.count({ where: { type: 'SEARCH', createdAt: { gte: rangeStart } } }),
      this.prisma.analyticsEvent.count({ where: { type: 'AI_QUERY', createdAt: { gte: rangeStart } } }),
      this.prisma.analyticsEvent.count({ where: { type: 'PRODUCT_CLICK', source: 'STANDARD', createdAt: { gte: rangeStart } } }),
      this.prisma.analyticsEvent.count({ where: { type: 'PRODUCT_CLICK', source: 'AI_ASSISTANT', createdAt: { gte: rangeStart } } }),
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
        take: 50,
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
        .filter((row) => row.query && row.query.trim() !== '')
        .map((row) => ({ query: row.query as string, count: row._count._all }) as TopQuery),
      aiTopProducts: aiClickRows
        .filter((row) => row.productId)
        .map((row) => ({
          productId: row.productId as string,
          name: names.get(row.productId as string) ?? row.productId ?? '',
          value: row._count._all,
        }) as ProductRankItem),
      zeroResultQueries: [...new Set(zeroRows.map((row) => row.query).filter((query): query is string => Boolean(query)))].slice(0, 10),
    };
  }

  private async productsAnalytics(rangeStart: Date, threshold: number): Promise<AnalyticsDashboard['products']> {
    const [soldRows, viewedRows, lowStockRows, zeroSales] = await Promise.all([
      this.prisma.$queryRaw<Array<{ productId: string; name: string; quantity: number }>>`
        SELECT oi."productId" AS "productId", MAX(oi."productNameSnapshot") AS name, SUM(oi."quantity")::int AS quantity
        FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
        WHERE o."paidAt" >= ${rangeStart} AND o."status" IN ('PAID','SHIPPED','COMPLETED')
        GROUP BY oi."productId" ORDER BY quantity DESC LIMIT 10`,
      this.prisma.analyticsEvent.groupBy({
        by: ['productId'],
        where: { type: 'PRODUCT_VIEW', productId: { not: null }, createdAt: { gte: rangeStart } },
        _count: { _all: true },
        orderBy: { _count: { productId: 'desc' } },
        take: 10,
      }),
      this.prisma.productSku.findMany({
        where: { stock: { lt: threshold }, product: { status: 'ON_SALE' } },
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

  /**
   * 转化漏斗：按「去重用户」构造嵌套口径（浏览 ⊇ 加购 ∪ 下单，加购 ⊇ 下单，下单 ⊇ 支付），
   * 保证阶段计数单调不增；匿名行为无法归属用户，不计入漏斗。
   */
  private async funnel(rangeStart: Date): Promise<FunnelStage[]> {
    const [orderUsers, paidUserRows, addUserRows, viewUserRows] = await Promise.all([
      this.prisma.order.findMany({ where: { createdAt: { gte: rangeStart } }, select: { userId: true } }),
      this.prisma.order.findMany({
        where: { createdAt: { gte: rangeStart }, status: { in: [...PAID_STATUSES] } },
        select: { userId: true },
      }),
      this.prisma.analyticsEvent.findMany({
        where: { type: 'ADD_TO_CART', createdAt: { gte: rangeStart }, userId: { not: null } },
        select: { userId: true },
        distinct: ['userId'],
      }),
      this.prisma.analyticsEvent.findMany({
        where: { type: 'PRODUCT_VIEW', createdAt: { gte: rangeStart }, userId: { not: null } },
        select: { userId: true },
        distinct: ['userId'],
      }),
    ]);

    const orderSet = new Set(orderUsers.map((row) => row.userId));
    const paidSet = new Set(paidUserRows.map((row) => row.userId));
    const addSet = new Set<string>(addUserRows.map((row) => row.userId!));
    for (const userId of orderSet) addSet.add(userId);
    const viewSet = new Set<string>(viewUserRows.map((row) => row.userId!));
    for (const userId of addSet) viewSet.add(userId);

    return [
      { stage: 'PRODUCT_VIEW', count: viewSet.size },
      { stage: 'ADD_TO_CART', count: addSet.size },
      { stage: 'ORDER_CREATED', count: orderSet.size },
      { stage: 'PAID', count: paidSet.size },
    ];
  }

  private async users(rangeStart: Date, days: number): Promise<AnalyticsDashboard['users']> {
    const [registrationRows, orderRows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ day: Date; count: number }>>`
        SELECT date_trunc('day', ("createdAt" + interval '8 hours')) AS day, COUNT(*)::int AS count
        FROM "User" WHERE "createdAt" >= ${rangeStart} GROUP BY 1 ORDER BY 1`,
      this.prisma.order.findMany({
        where: { createdAt: { gte: rangeStart } },
        select: { userId: true, createdAt: true },
      }),
    ]);

    const registrations = [];
    for (let offset = 0; offset < days; offset += 1) {
      const key = dayKey(addDays(beijingDayStart(new Date()), -offset));
      const row = registrationRows.find((entry) => dayKey(entry.day) === key);
      registrations.push({ date: key, count: row ? Number(row.count) : 0 });
    }

    const ordersByUser = new Map<string, number>();
    for (const order of orderRows) ordersByUser.set(order.userId, (ordersByUser.get(order.userId) ?? 0) + 1);
    const firstOrderRows = await this.prisma.order.groupBy({ by: ['userId'], _min: { createdAt: true } });
    const firstOrderByUser = new Map(firstOrderRows.map((row) => [row.userId, row._min.createdAt]));

    let newUsers = 0;
    let returningUsers = 0;
    for (const userId of ordersByUser.keys()) {
      const firstOrder = firstOrderByUser.get(userId);
      if (firstOrder && firstOrder < rangeStart) returningUsers += 1;
      else newUsers += 1;
    }
    const repeatUsers = [...ordersByUser.values()].filter((count) => count >= 2).length;
    const usersWithOrders = ordersByUser.size;
    const totalOrders = orderRows.length;

    return {
      registrations: registrations.sort((a, b) => a.date.localeCompare(b.date)),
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