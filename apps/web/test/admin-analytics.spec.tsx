import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAnalyticsPage } from '../src/features/admin/AdminAnalyticsPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';

const ADMIN = { id: 'u2', email: 'a@b.com', name: 'A', role: 'ADMIN', createdAt: '2026-11-01T00:00:00.000Z' };

const DASHBOARD = {
  days: 7,
  kpis: {
    gmvToday: 399,
    gmvYesterday: 200,
    ordersToday: 2,
    ordersYesterday: 1,
    paidConversionToday: 50,
    paidConversionYesterday: 100,
    totalUsers: 12,
    aiQueriesToday: 3,
    aiQueriesYesterday: 1,
  },
  trend: [
    { date: '2026-11-15', gmv: 200, orders: 1, aov: 200 },
    { date: '2026-11-16', gmv: 399, orders: 2, aov: 199.5 },
  ],
  categorySales: [{ name: '家居', value: 499 }],
  paymentChannels: [{ channel: 'ALIPAY', count: 1, amount: 399 }],
  search: {
    standardCount: 2,
    aiCount: 3,
    standardClicks: 1,
    aiClicks: 4,
    topQueries: [{ query: '蓝牙耳机', count: 2 }],
    aiTopProducts: [{ productId: 'p1', name: '云感四件套', value: 2 }],
    zeroResultQueries: ['不存在的商品'],
  },
  products: {
    topSold: [{ productId: 'p1', name: '云感四件套', value: 3 }],
    topViewed: [{ productId: 'p1', name: '云感四件套', value: 5 }],
    lowStock: [{ skuId: 'sku-1', productName: '云感四件套', specName: '奶油白', stock: 3 }],
    zeroSalesCount: 1,
  },
  funnel: [
    { stage: 'PRODUCT_VIEW', count: 10 },
    { stage: 'ADD_TO_CART', count: 4 },
    { stage: 'ORDER_CREATED', count: 2 },
    { stage: 'PAID', count: 1 },
  ],
  users: {
    registrations: [{ date: '2026-11-16', count: 2 }],
    newVsReturning: { newUsers: 2, returningUsers: 1 },
    repeatRate: 50,
    avgOrdersPerUser: 1.5,
  },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

interface Recorded {
  url: string;
}

function mockFetch(payload: unknown = DASHBOARD) {
  const calls: Recorded[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(ADMIN);
    calls.push({ url });
    if (url.includes('/admin/analytics')) return json(payload);
    return json({});
  });
  return calls;
}

function renderAnalytics() {
  return render(
    <MemoryRouter initialEntries={['/admin/analytics']}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <Routes>
            <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeAll(() => {
  class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

afterAll(() => vi.unstubAllGlobals());

beforeEach(() => vi.restoreAllMocks());

describe('AdminAnalyticsPage', () => {
  it('渲染六区块：KPI/趋势/搜索 AI/商品低库存/漏斗/用户', async () => {
    const calls = mockFetch();
    renderAnalytics();

    expect(await screen.findByText('数据分析看板')).toBeInTheDocument();
    // KPI
    expect(screen.getByText('今日 GMV')).toBeInTheDocument();
    expect(screen.getAllByText('399').length).toBeGreaterThan(0);
    expect(screen.getAllByText('50%').length).toBeGreaterThan(0);
    // 搜索 vs AI
    expect(screen.getByText('搜索 vs AI 导购')).toBeInTheDocument();
    expect(screen.getByText('蓝牙耳机')).toBeInTheDocument();
    // 低库存
    expect(screen.getAllByText('云感四件套').length).toBeGreaterThan(0);
    expect(screen.getByText('奶油白')).toBeInTheDocument();
    // 漏斗
    expect(screen.getByText('浏览商品')).toBeInTheDocument();
    expect(screen.getAllByText('10').length).toBeGreaterThan(0);
    // 图表容器与 AI 榜单\n    expect(screen.getByTestId('trend-chart')).toBeInTheDocument();\n    expect(screen.getByTestId('category-donut')).toBeInTheDocument();\n    expect(screen.getByTestId('registration-line')).toBeInTheDocument();\n    expect(screen.getByText('AI 推荐点击 Top')).toBeInTheDocument();\n    expect(screen.getByText('浏览 Top')).toBeInTheDocument();\n    expect(screen.getByText('转化率')).toBeInTheDocument();\n\n    // 用户
    expect(screen.getByText('复购率')).toBeInTheDocument();

    expect(calls.some((call) => call.url.includes('/api/admin/analytics?days=7'))).toBe(true);
  });

  it('切换 30 天 → 请求 days=30', async () => {
    const calls = mockFetch();
    renderAnalytics();
    await screen.findByText('数据分析看板');
    await userEvent.setup().click(screen.getByRole('button', { name: '近 30 天' }));
    await waitFor(() => expect(calls.some((call) => call.url.includes('/api/admin/analytics?days=30'))).toBe(true));
  });
});
