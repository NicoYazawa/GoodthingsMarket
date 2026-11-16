import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OrderDetailPage } from '../src/features/orders/OrderDetailPage.js';
import { parseAddressSnapshot } from '../src/features/orders/address-snapshot.js';
import { formatDateTime } from '../src/lib/format.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

const ORDER = {
  id: 'o1',
  orderNo: 'GM202611160001',
  status: 'PENDING_PAYMENT',
  totalAmount: 798,
  addressSnapshot: { receiverName: '张三', phone: '13800138000', province: '浙江省', city: '杭州市', district: '西湖区', detail: '文一西路 100 号' },
  createdAt: '2026-11-16T08:30:00.000Z',
  paidAt: null,
  shippedAt: null,
  completedAt: null,
  cancelDeadline: '2026-11-16T09:00:00.000Z',
  trackingNo: null,
  carrier: null,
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
  history: [
    { id: 'h1', fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'USER', note: null, createdAt: '2026-11-16T08:30:00.000Z' },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function mockFetch(overrides: Record<string, () => Response> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    const fragment = Object.keys(overrides).find((key) => url.includes(key));
    if (fragment) return overrides[fragment]!();
    return json(ORDER);
  });
}

function renderDetail(initial = '/orders/o1') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/orders/:id" element={<OrderDetailPage />} />
              <Route path="/orders/:id/pay" element={<div>PAY PAGE</div>} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());
afterEach(() => vi.useRealTimers());

describe('OrderDetailPage', () => {
  it('渲染单号/状态/地址/商品/金额/时间线/支付截止提示', async () => {
    mockFetch();
    renderDetail();
    expect(await screen.findByText('GM202611160001')).toBeInTheDocument();
    expect(screen.getAllByText('待付款').length).toBeGreaterThan(0);
    expect(screen.getByText(/文一西路 100 号/)).toBeInTheDocument();
    expect(screen.getByText('云感四件套')).toBeInTheDocument();
    expect(screen.getByText(/奶油白\/1\.8m/)).toBeInTheDocument();
    expect(screen.getAllByText('798.00').length).toBeGreaterThan(0);
    expect(screen.getByText('提交订单')).toBeInTheDocument();
    expect(screen.getByText(/前完成支付/)).toBeInTheDocument();
  });

  it('PENDING_PAYMENT：取消订单 POST /cancel 并刷新为已取消', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const cancelled = {
      ...ORDER,
      status: 'CANCELLED',
      cancelDeadline: null,
      history: [
        ...ORDER.history,
        {
          id: 'h2',
          fromStatus: 'PENDING_PAYMENT',
          toStatus: 'CANCELLED',
          operator: 'USER',
          note: null,
          createdAt: '2026-11-16T08:40:00.000Z',
        },
      ],
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
      if (url.includes('/auth/me')) return json(USER);
      if (url.includes('/api/orders/o1/cancel')) {
        expect((init as RequestInit).method).toBe('POST');
        return json(cancelled);
      }
      return json(ORDER);
    });
    renderDetail();
    await screen.findByText('GM202611160001');
    await userEvent.setup().click(screen.getByRole('button', { name: /取消订单/ }));
    await waitFor(() => expect(screen.getAllByText('订单已取消').length).toBeGreaterThan(0));
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/api/orders/o1/cancel'))).toBe(true);
  });

  it('PENDING_PAYMENT：去支付跳转支付页', async () => {
    mockFetch();
    renderDetail();
    await screen.findByText('GM202611160001');
    await userEvent.setup().click(screen.getByRole('button', { name: /去支付/ }));
    expect(await screen.findByText('PAY PAGE')).toBeInTheDocument();
  });

  it('?paid=1 支付返回：显示确认中横幅，刷新后订单变已支付', async () => {
    let orderCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
      if (url.includes('/auth/me')) return json(USER);
      orderCalls += 1;
      const paid = { ...ORDER, status: 'PAID', paidAt: '2026-11-16T08:40:00.000Z', cancelDeadline: null };
      return json(orderCalls >= 2 ? paid : ORDER);
    });
    renderDetail('/orders/o1?paid=1');
    expect(await screen.findByText(/支付结果确认中/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /刷新状态/ }));
    await waitFor(() => expect(screen.getAllByText('待发货').length).toBeGreaterThan(0));
  });

  it('SHIPPED：确认收货 POST confirm-receipt 并刷新为已完成', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const shipped = { ...ORDER, status: 'SHIPPED', cancelDeadline: null };
    const received = {
      ...shipped,
      status: 'COMPLETED',
      completedAt: '2026-11-16T10:00:00.000Z',
      history: [
        ...ORDER.history,
        {
          id: 'h2',
          fromStatus: 'SHIPPED',
          toStatus: 'COMPLETED',
          operator: 'USER',
          note: null,
          createdAt: '2026-11-16T10:00:00.000Z',
        },
      ],
    };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
      if (url.includes('/auth/me')) return json(USER);
      if (url.includes('/api/orders/o1/confirm-receipt')) {
        expect((init as RequestInit).method).toBe('POST');
        return json(received);
      }
      return json(shipped);
    });
    renderDetail();
    await screen.findByText('GM202611160001');
    await userEvent.setup().click(screen.getByRole('button', { name: /确认收货/ }));
    await waitFor(() => expect(screen.getByText('已确认收货')).toBeInTheDocument());
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/confirm-receipt'))).toBe(true);
  });

  it('取消失败（409 非法迁移）→ 共享词典错误 toast 并重取详情', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
      if (url.includes('/auth/me')) return json(USER);
      if (url.includes('/api/orders/o1/cancel')) return json({ code: 'ORDER_ILLEGAL_TRANSITION', message: 'bad' }, 409);
      return json(ORDER);
    });
    renderDetail();
    await screen.findByText('GM202611160001');
    await userEvent.setup().click(screen.getByRole('button', { name: /取消订单/ }));
    expect(await screen.findByText('订单状态不允许该操作')).toBeInTheDocument();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/api/orders/o1')).length,
      ).toBeGreaterThan(1),
    );
  });

  it('取消弹窗点「取消」→ 不发 POST', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const fetchMock = mockFetch();
    renderDetail();
    await screen.findByText('GM202611160001');
    await userEvent.setup().click(screen.getByRole('button', { name: /取消订单/ }));
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/api/orders/o1/cancel'))).toBe(false);
  });

  it('PAID 状态无操作按钮（动作只由状态驱动）', async () => {
    const paid = { ...ORDER, status: 'PAID', cancelDeadline: null };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
      if (url.includes('/auth/me')) return json(USER);
      return json(paid);
    });
    renderDetail();
    await screen.findByText('GM202611160001');
    expect(screen.queryByRole('button', { name: /取消订单/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /确认收货/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /去支付/ })).not.toBeInTheDocument();
  });
  it('?paid=1 自动轮询：不点击，3s 后订单状态自动更新', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let orderCalls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
      if (url.includes('/auth/me')) return json(USER);
      orderCalls += 1;
      const paid = { ...ORDER, status: 'PAID', paidAt: '2026-11-16T08:40:00.000Z', cancelDeadline: null };
      return json(orderCalls >= 2 ? paid : ORDER);
    });
    renderDetail('/orders/o1?paid=1');
    expect(await screen.findByText(/支付结果确认中/)).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(3200);
    await waitFor(() => expect(screen.getAllByText('待发货').length).toBeGreaterThan(0));
  });

  it('非支付返回（无 ?paid=1）不自动轮询', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = mockFetch();
    renderDetail();
    await screen.findByText('GM202611160001');
    const countOrderGets = () =>
      fetchMock.mock.calls.filter(([input]) => String(input).endsWith('/api/orders/o1')).length;
    const before = countOrderGets();
    await vi.advanceTimersByTimeAsync(3200);
    expect(countOrderGets()).toBe(before);
  });

  it('?paid=1 且已支付 → 显示支付成功横幅', async () => {
    mockFetch({ '/api/orders/o1': () => json({ ...ORDER, status: 'PAID', cancelDeadline: null }) });
    renderDetail('/orders/o1?paid=1');
    expect(await screen.findByText(/支付成功，订单已更新/)).toBeInTheDocument();
  });
  it('已发货订单展示物流信息（承运商 + 单号）', async () => {
    mockFetch({
      '/api/orders/o1': () =>
        json({ ...ORDER, status: 'SHIPPED', trackingNo: 'SF123456', carrier: '顺丰', cancelDeadline: null }),
    });
    renderDetail();
    expect(await screen.findByText('物流信息')).toBeInTheDocument();
    expect(screen.getByText('顺丰 · SF123456')).toBeInTheDocument();
  });
});

describe('order helpers', () => {
  it('parseAddressSnapshot 对畸形值安全降级；formatDateTime 非法 ISO 回退原值', () => {
    expect(parseAddressSnapshot(null)).toBeNull();
    expect(parseAddressSnapshot('x')).toBeNull();
    expect(parseAddressSnapshot([])).toBeNull();
    const parsed = parseAddressSnapshot({ receiverName: '张三', phone: 123 });
    expect(parsed?.receiverName).toBe('张三');
    expect(parsed?.phone).toBeUndefined();
    expect(formatDateTime('not-a-date', 'zh-CN')).toBe('not-a-date');
  });
});
