import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminOrdersPage } from '../src/features/admin/AdminOrdersPage.js';
import { AdminOrderDetailPage } from '../src/features/admin/AdminOrderDetailPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const ADMIN = { id: 'u2', email: 'a@b.com', name: 'A', role: 'ADMIN', createdAt: '2026-11-01T00:00:00.000Z' };
const BUYER = { id: 'u1', email: 'buyer@b.com', name: '买家', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

const ORDER = {
  id: 'o1',
  orderNo: 'GM202611160001',
  status: 'PAID',
  totalAmount: 399,
  addressSnapshot: { receiverName: '张三', phone: '13800138000', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号' },
  items: [
    {
      id: 'oi1',
      skuId: 'sku-1',
      productId: 'p1',
      productNameSnapshot: '云感四件套',
      skuSpecSnapshot: '奶油白',
      priceSnapshot: 399,
      quantity: 1,
      imageUrlSnapshot: null,
    },
  ],
  history: [{ id: 'h1', fromStatus: 'PENDING_PAYMENT', toStatus: 'PAID', operator: 'SYSTEM', note: 'paid', createdAt: '2026-11-16T08:30:00.000Z' }],
  createdAt: '2026-11-16T08:00:00.000Z',
  paidAt: '2026-11-16T08:30:00.000Z',
  shippedAt: null,
  completedAt: null,
  cancelDeadline: null,
  trackingNo: null,
  carrier: null,
};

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

interface Recorded {
  url: string;
  method: string;
  body?: unknown;
}

function mockFetch(orderOverride: Record<string, unknown> = {}) {
  const calls: Recorded[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(ADMIN);
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.includes('/api/admin/orders/o1/ship')) {
      return json({ order: { ...ORDER, status: 'SHIPPED', trackingNo: 'SF123', carrier: '顺丰' }, user: BUYER });
    }
    if (url.includes('/api/admin/orders/o1')) return json({ order: { ...ORDER, ...orderOverride }, user: BUYER });
    if (url.includes('/api/admin/orders')) {
      return json({
        items: [{ ...ORDER, user: { id: 'u1', name: '买家', email: 'buyer@b.com' } }],
        total: 1,
        page: 1,
        limit: 10,
      });
    }
    return json({});
  });
  return { calls };
}

function renderAdmin(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/admin/orders" element={<AdminOrdersPage />} />
              <Route path="/admin/orders/:id" element={<AdminOrderDetailPage />} />
            </Routes>
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('AdminOrdersPage', () => {
  it('渲染订单列表（下单号/买家/状态）；状态 tab 写 URL', async () => {
    mockFetch();
    renderAdmin('/admin/orders');
    expect(await screen.findByText('GM202611160001')).toBeInTheDocument();
    expect(screen.getByText('买家 · buyer@b.com')).toBeInTheDocument();
    expect(screen.getAllByText('待发货').length).toBeGreaterThan(0);

    await userEvent.setup().click(screen.getByRole('tab', { name: '待发货' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/admin/orders?status=PAID'));
  });
});

describe('AdminOrderDetailPage', () => {
  it('非 PAID（已发货）订单不展示发货表单', async () => {
    mockFetch({ status: 'SHIPPED', trackingNo: 'SF1' });
    renderAdmin('/admin/orders/o1');
    expect(await screen.findByText('GM202611160001')).toBeInTheDocument();
    expect(screen.queryByLabelText('物流单号')).not.toBeInTheDocument();
  });

  it('PAID 订单：填物流信息 → POST ship（body 含 trackingNo/carrier）', async () => {
    const { calls } = mockFetch();
    renderAdmin('/admin/orders/o1');
    expect(await screen.findByText('GM202611160001')).toBeInTheDocument();
    expect(screen.getByText('买家 · buyer@b.com')).toBeInTheDocument();
    expect(screen.getByText('云感四件套 · 奶油白 × 1')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('物流单号'), 'SF123');
    await user.type(screen.getByLabelText('承运商'), '顺丰');
    await user.click(screen.getByRole('button', { name: '确认发货' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST' && call.url.endsWith('/api/admin/orders/o1/ship'))).toBe(true));
    const post = calls.find((call) => call.method === 'POST')!;
    expect(post.body).toEqual({ trackingNo: 'SF123', carrier: '顺丰' });
    expect(await screen.findByText('发货成功')).toBeInTheDocument();
  });
});
