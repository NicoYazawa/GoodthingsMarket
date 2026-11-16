import { z } from 'zod';

export const ANALYTICS_EVENT_TYPES = ['SEARCH', 'AI_QUERY', 'PRODUCT_CLICK', 'PRODUCT_VIEW', 'ADD_TO_CART'] as const;
export type AnalyticsEventType = (typeof ANALYTICS_EVENT_TYPES)[number];

export const ANALYTICS_EVENT_SOURCES = ['STANDARD', 'AI_ASSISTANT', 'DIRECT'] as const;
export type AnalyticsEventSource = (typeof ANALYTICS_EVENT_SOURCES)[number];

/**
 * 事件采集请求：服务端忽略 body 中的 userId（鉴权端点从 token 取，公开端点置空），
 * metadata 由各 type 自行约定（如 SEARCH.resultCount）。
 */
export const trackEventSchema = z.object({
  type: z.enum(ANALYTICS_EVENT_TYPES),
  source: z.enum(ANALYTICS_EVENT_SOURCES),
  query: z.string().trim().max(200).optional(),
  productId: z.string().max(64).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type TrackEventInput = z.infer<typeof trackEventSchema>;

export interface AnalyticsKpi {
  gmvToday: number;
  gmvYesterday: number;
  ordersToday: number;
  ordersYesterday: number;
  paidConversionToday: number;
  paidConversionYesterday: number;
  totalUsers: number;
  aiQueriesToday: number;
  aiQueriesYesterday: number;
}

export interface TrendPoint {
  date: string;
  gmv: number;
  orders: number;
  aov: number;
}

export interface CategorySales {
  name: string;
  value: number;
}

export interface PaymentChannelStat {
  channel: string;
  count: number;
  amount: number;
}

export interface TopQuery {
  query: string;
  count: number;
}

export interface ProductRankItem {
  productId: string;
  name: string;
  value: number;
}

export interface LowStockItem {
  skuId: string;
  productName: string;
  specName: string;
  stock: number;
}

export interface SearchAnalytics {
  standardCount: number;
  aiCount: number;
  standardClicks: number;
  aiClicks: number;
  topQueries: TopQuery[];
  aiTopProducts: ProductRankItem[];
  zeroResultQueries: string[];
}

export interface ProductAnalytics {
  topSold: ProductRankItem[];
  topViewed: ProductRankItem[];
  lowStock: LowStockItem[];
  zeroSalesCount: number;
}

export interface FunnelStage {
  stage: 'PRODUCT_VIEW' | 'ADD_TO_CART' | 'ORDER_CREATED' | 'PAID';
  count: number;
}

export interface UserAnalytics {
  registrations: { date: string; count: number }[];
  newVsReturning: { newUsers: number; returningUsers: number };
  repeatRate: number;
  avgOrdersPerUser: number;
}

export interface AnalyticsDashboard {
  days: 7 | 30;
  kpis: AnalyticsKpi;
  trend: TrendPoint[];
  categorySales: CategorySales[];
  paymentChannels: PaymentChannelStat[];
  search: SearchAnalytics;
  products: ProductAnalytics;
  funnel: FunnelStage[];
  users: UserAnalytics;
}

export const analyticsDaysSchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((value) => value === 7 || value === 30, { message: 'days must be 7 or 30' })
    .default(7),
});
export type AnalyticsDaysQuery = z.infer<typeof analyticsDaysSchema>;