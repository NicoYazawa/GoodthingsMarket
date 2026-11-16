import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PayPage } from '../src/features/pay/PayPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };
const ORDER = {
  id: 'o1',
  orderNo: 'GM202611160001',
  status: 'PENDING_PAYMENT',
  totalAmount: 399,
  addressSnapshot: { receiverName: '张三' },
  createdAt: '2026-11-16T08:30:00.000Z',
  paidAt: null,
  shippedAt: null,
  completedAt: null,
  cancelDeadline: '2099-11-16T09:00:00.000Z',
  trackingNo: null,
  carrier: null,
  items: [
    { id: 'oi1', skuId: 's1', productId: 'p1', productNameSnapshot: '云感四件套', skuSpecSnapshot: '奶油白', priceSnapshot: 399, quantity: 1, imageUrlSnapshot: null },
  ],
  history: [{ id: 'h1', fromStatus: null, toStatus: 'PENDING_PAYMENT', operator: 'USER', note: null, createdAt: '2026-11-16T08:30:00.000Z' }],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

interface Recorded {
  url: string;
  method: string;
  body?: unknown;
}

function mockFetch(order: () => Response, payment: (body: unknown) => Response | Promise<Response>) {
  const calls: Recorded[] = [];
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.includes('/api/orders/o1/payments')) return payment(init?.body ? JSON.parse(String(init.body)) : undefined);
    return order();
  });
  return { spy, calls };
}

function renderPay() {
  return render(
    <MemoryRouter initialEntries={['/orders/o1/pay']}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/orders/:id/pay" element={<PayPage />} />
              <Route path="/orders/:id" element={<div>ORDER DETAIL</div>} />
              <Route path="/orders" element={<div>ORDERS</div>} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const stripeSuccess = () => json({ paymentId: 'pay1', provider: 'STRIPE', payUrl: 'https://checkout.stripe.test/1' }, 201);
const alipaySuccess = () => json({ paymentId: 'pay1', provider: 'ALIPAY', payUrl: 'https://alipay.test/1' }, 201);

beforeEach(() => vi.restoreAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe('PayPage', () => {
  it('渲染金额与渠道选项；默认选中支付宝', async () => {
    mockFetch(() => json(ORDER), alipaySuccess);
    renderPay();
    expect(await screen.findByText('399.00')).toBeInTheDocument();
    expect(screen.getByText('GM202611160001')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /支付宝/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Stripe|信用卡/ })).not.toBeChecked();
    expect(screen.getByRole('button', { name: /去支付/ })).toBeEnabled();
  });

  it('选择 Stripe 后创建支付：POST body provider=STRIPE，并跳转 payUrl', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    const { calls } = mockFetch(() => json(ORDER), stripeSuccess);
    renderPay();
    await screen.findByText('399.00');
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: /Stripe|信用卡/ }));
    await user.click(screen.getByRole('button', { name: /去支付/ }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.test/1'));
    const posts = calls.filter((call) => call.method === 'POST' && call.url.includes('/payments'));
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toEqual({ provider: 'STRIPE' });
  });

  it('提交中再次点击只创建一个支付单（防重复创建）', async () => {
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    let resolvePayment: ((response: Response) => void) | undefined;
    const pending = new Promise<Response>((resolve) => {
      resolvePayment = resolve;
    });
    const { calls } = mockFetch(() => json(ORDER), () => pending);
    renderPay();
    await screen.findByText('399.00');
    const user = userEvent.setup();
    const button = screen.getByRole('button', { name: /去支付/ });
    await user.click(button);
    await user.click(button);
    const posts = calls.filter((call) => call.method === 'POST' && call.url.includes('/payments'));
    expect(posts).toHaveLength(1);
    resolvePayment?.(json({ paymentId: 'pay1', provider: 'ALIPAY', payUrl: 'https://alipay.test/1' }, 201));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://alipay.test/1'));
  });

  it('订单不可支付（已支付）→ 提示并可返回订单详情', async () => {
    mockFetch(() => json({ ...ORDER, status: 'PAID' }), alipaySuccess);
    renderPay();
    expect(await screen.findByText('该订单当前不可支付')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('link', { name: /返回订单/ }));
    expect(await screen.findByText('ORDER DETAIL')).toBeInTheDocument();
  });

  it('过期订单 → 显示支付已超时', async () => {
    mockFetch(() => json({ ...ORDER, cancelDeadline: '2020-01-01T00:00:00.000Z' }), alipaySuccess);
    renderPay();
    expect(await screen.findByText(/支付已超时/)).toBeInTheDocument();
  });

  it('订单加载失败 → 错误态 + 重试', async () => {
    let failed = true;
    mockFetch(
      () => (failed ? json({ code: 'INTERNAL_ERROR', message: 'x' }, 500) : json(ORDER)),
      alipaySuccess,
    );
    renderPay();
    expect(await screen.findByText(/订单加载失败/)).toBeInTheDocument();
    failed = false;
    await userEvent.setup().click(screen.getByRole('button', { name: /重试/ }));
    expect(await screen.findByText('399.00')).toBeInTheDocument();
  });

  it('创建支付失败（会话失效 401）→ 共享词典错误 toast', async () => {
    mockFetch(() => json(ORDER), () => json({ code: 'AUTH_UNAUTHENTICATED', message: 'x' }, 401));
    renderPay();
    await screen.findByText('399.00');
    await userEvent.setup().click(screen.getByRole('button', { name: /去支付/ }));
    expect(await screen.findByText('请先登录')).toBeInTheDocument();
  });

  it('创建支付失败（渠道未配置）→ danger toast 文案', async () => {
    mockFetch(() => json(ORDER), () => json({ code: 'PAYMENT_NOT_CONFIGURED', message: 'x' }, 503));
    renderPay();
    await screen.findByText('399.00');
    await userEvent.setup().click(screen.getByRole('button', { name: /去支付/ }));
    expect(await screen.findByText('支付渠道未配置')).toBeInTheDocument();
  });
});
