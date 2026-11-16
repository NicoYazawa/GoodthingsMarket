import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CheckoutPage } from '../src/features/checkout/CheckoutPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };
const ADDRESS = {
  id: 'a1',
  receiverName: '张三',
  phone: '13800138000',
  province: '浙江省',
  city: '杭州市',
  district: '西湖区',
  detail: '文一西路 100 号',
  isDefault: true,
};
// 列表里非默认地址排在前面：用于验证「优先选默认地址」而不是简单取第一条
const ADDRESS2 = {
  id: 'a2',
  receiverName: '李四',
  phone: '13900139000',
  province: '浙江省',
  city: '杭州市',
  district: '西湖区',
  detail: '文一西路 200 号',
  isDefault: false,
};
const CART = {
  items: [
    {
      id: 'ci1',
      skuId: 's1',
      quantity: 2,
      specName: '奶油白',
      price: 399,
      stock: 10,
      productId: 'p1',
      nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
      imageUrl: null,
    },
  ],
  totalAmount: 798,
};
const ORDER = {
  id: 'o1',
  orderNo: 'GM202611160001',
  status: 'PENDING_PAYMENT',
  totalAmount: 798,
  addressSnapshot: ADDRESS,
  createdAt: '2026-11-16T00:00:00.000Z',
  paidAt: null,
  shippedAt: null,
  completedAt: null,
  cancelDeadline: null,
  trackingNo: null,
  carrier: null,
  items: [
    {
      id: 'oi1',
      skuId: 's1',
      productId: 'p1',
      productNameSnapshot: '云感四件套',
      skuSpecSnapshot: '奶油白',
      priceSnapshot: 399,
      quantity: 2,
      imageUrlSnapshot: null,
    },
  ],
  history: [
    { id: 'h1', fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'USER', note: null, createdAt: '2026-11-16T00:00:00.000Z' },
  ],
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

function mockFetch(extra: Record<string, () => Response> = {}) {
  const calls: Recorded[] = [];
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const fragment = Object.keys(extra).find((key) => url.includes(key));
    if (fragment) return extra[fragment]!();
    if (url.includes('/api/cart')) return json(CART);
    if (url.includes('/api/addresses')) return json([ADDRESS2, ADDRESS]);
    return json({});
  });
  return { spy, calls };
}

function renderCheckout() {
  return render(
    <MemoryRouter initialEntries={['/checkout']}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/orders/:id" element={<div>ORDER DETAIL ROUTE</div>} />
            </Routes>
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('CheckoutPage', () => {
  it('默认地址自动选中（即使列表里非默认地址在前）；渲染商品清单与应付金额', async () => {
    mockFetch();
    renderCheckout();
    expect(await screen.findByText(/文一西路 100 号/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /张三/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /李四/ })).not.toBeChecked();
    expect(screen.getByText('云感四件套')).toBeInTheDocument();
    expect(screen.getAllByText('798.00').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /提交订单/ })).toBeEnabled();
  });

  it('切换收货地址后提交：POST body 使用新地址', async () => {
    const { calls } = mockFetch({ '/api/orders': () => json(ORDER, 201) });
    renderCheckout();
    await screen.findByText('云感四件套');
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: /李四/ }));
    await user.click(screen.getByRole('button', { name: /提交订单/ }));
    await screen.findByText('ORDER DETAIL ROUTE');
    const post = calls.find((call) => call.method === 'POST' && call.url.includes('/api/orders'));
    expect(post?.body).toMatchObject({ addressId: 'a2' });
  });

  it('下单失败（库存不足）→ 共享词典错误 toast 且停留结算页', async () => {
    mockFetch({ '/api/orders': () => json({ code: 'INSUFFICIENT_STOCK', message: 'no stock' }, 400) });
    renderCheckout();
    await screen.findByText('云感四件套');
    await userEvent.setup().click(screen.getByRole('button', { name: /提交订单/ }));
    expect(await screen.findByText('库存不足')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toBe('/checkout');
  });

  it('提交订单 POST /api/orders 并跳转订单详情', async () => {
    const { calls } = mockFetch({ '/api/orders': () => json(ORDER, 201) });
    renderCheckout();
    await screen.findByText('云感四件套');
    await userEvent.setup().click(screen.getByRole('button', { name: /提交订单/ }));
    expect(await screen.findByText('ORDER DETAIL ROUTE')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toBe('/orders/o1');
    const post = calls.find((call) => call.method === 'POST' && call.url.includes('/api/orders'));
    expect(post?.body).toEqual({ addressId: 'a1', items: [{ skuId: 's1', quantity: 2 }] });
  });

  it('无地址时提交禁用并提示先添加地址', async () => {
    mockFetch({ '/api/addresses': () => json([]) });
    renderCheckout();
    expect(await screen.findByText(/还没有收货地址/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /提交订单/ })).toBeDisabled();
  });
});
