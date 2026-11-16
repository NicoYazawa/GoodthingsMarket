import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdersPage } from '../src/features/orders/OrdersPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

const order = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  orderNo: 'GM202611160001',
  status: 'PENDING_PAYMENT',
  totalAmount: 798,
  createdAt: '2026-11-16T08:30:00.000Z',
  items: [
    {
      id: 'oi1',
      skuId: 's1',
      productId: 'p1',
      productNameSnapshot: '云感四件套',
      skuSpecSnapshot: '奶油白/1.8m',
      priceSnapshot: 399,
      quantity: 2,
      imageUrlSnapshot: null,
    },
  ],
  ...over,
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function LocationProbe() {
  const location = useLocation();
  return (
    <span data-testid="location">
      {location.pathname}
      {location.search}
    </span>
  );
}

function mockFetch() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    if (url.includes('/api/orders')) {
      if (url.includes('status=PAID')) return json({ items: [], total: 0, page: 1, limit: 10 });
      return json({ items: [order()], total: 1, page: 1, limit: 10 });
    }
    return json({});
  });
}

function renderOrders(initial = '/orders') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/orders/:id" element={<div>ORDER DETAIL</div>} />
            </Routes>
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('OrdersPage', () => {
  it('渲染订单卡（单号/状态/件数/合计）并可进入详情', async () => {
    mockFetch();
    renderOrders();
    expect(await screen.findByText('GM202611160001')).toBeInTheDocument();
    expect(screen.getAllByText('待付款').length).toBeGreaterThan(0);
    expect(screen.getByText(/共 2 件商品/)).toBeInTheDocument();
    expect(screen.getAllByText('798.00').length).toBeGreaterThan(0);
    expect(screen.getByText('云感四件套')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('link', { name: /查看详情/ }));
    expect(await screen.findByText('ORDER DETAIL')).toBeInTheDocument();
  });

  it('状态 tab 写 URL 并带 status 请求；空态展示', async () => {
    mockFetch();
    renderOrders('/orders?status=PAID');
    expect(await screen.findByText(/暂无相关订单/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('tab', { name: '全部' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/orders'));
    expect(await screen.findByText('GM202611160001')).toBeInTheDocument();
  });

  it('非法 status 参数被忽略（请求不带 status）', async () => {
    const fetchMock = mockFetch();
    renderOrders('/orders?status=NOPE');
    await screen.findByText('GM202611160001');
    const orderCalls = fetchMock.mock.calls.map(([input]) => String(input)).filter((url) => url.includes('/api/orders'));
    expect(orderCalls.some((url) => url.includes('status='))).toBe(false);
  });
});
