import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CartPage } from '../src/features/cart/CartPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

const item = (over: Record<string, unknown> = {}) => ({
  id: 'ci1',
  skuId: 's1',
  quantity: 1,
  specName: '奶油白/1.8m',
  price: 399,
  stock: 10,
  productId: 'p1',
  nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
  imageUrl: null,
  ...over,
});

const cart = (items: unknown[], totalAmount = 399) => ({ items, totalAmount });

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

function mockFetch(handlers: Record<string, () => Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    const fragment = Object.keys(handlers).find((key) => url.includes(key));
    return fragment ? handlers[fragment]!() : json(cart([]), 200);
  });
}

function renderCart() {
  return render(
    <MemoryRouter initialEntries={['/cart']}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/cart" element={<CartPage />} />
              <Route path="/products" element={<div>PRODUCTS</div>} />
              <Route path="/checkout" element={<div>CHECKOUT</div>} />
            </Routes>
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('CartPage', () => {
  it('渲染条目、件数、合计；去结算跳 /checkout', async () => {
    mockFetch({ '/api/cart': () => json(cart([item({ quantity: 2 })], 798)) });
    renderCart();
    expect(await screen.findByText('云感四件套')).toBeInTheDocument();
    expect(screen.getByText('奶油白/1.8m')).toBeInTheDocument();
    expect(screen.getByText(/共 2 件商品/)).toBeInTheDocument();
    expect(screen.getAllByText('798.00').length).toBeGreaterThan(0);
    await userEvent.setup().click(screen.getByRole('button', { name: /去结算/ }));
    expect(await screen.findByText('CHECKOUT')).toBeInTheDocument();
  });

  it('数量加减 PATCH 更新购物车与合计', async () => {
    const fetchMock = mockFetch({
      '/api/cart/items/ci1': () => json(cart([item({ quantity: 2 })], 798)),
      '/api/cart': () => json(cart([item()], 399)),
    });
    renderCart();
    await screen.findByText('云感四件套');
    await userEvent.setup().click(screen.getByRole('button', { name: 'increase' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/api/cart/items/ci1'))).toBe(true),
    );
    const patch = fetchMock.mock.calls.find(([input]) => String(input).includes('/api/cart/items/ci1'))!;
    expect((patch[1] as RequestInit).method).toBe('PATCH');
    expect(JSON.parse(String((patch[1] as RequestInit).body))).toEqual({ quantity: 2 });
    await waitFor(() => expect(screen.getAllByText('798.00').length).toBeGreaterThan(0));
  });

  it('删除条目调用 DELETE 并展示空态', async () => {
    let removed = false;
    const fetchMock = mockFetch({
      '/api/cart/items/ci1': () => {
        removed = true;
        return new Response(null, { status: 204 });
      },
      '/api/cart': () => json(removed ? cart([]) : cart([item()])),
    });
    renderCart();
    await screen.findByText('云感四件套');
    await userEvent.setup().click(screen.getByRole('button', { name: /删除/ }));
    await waitFor(() => expect(screen.getByText(/购物车还是空的/)).toBeInTheDocument());
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) => String(input).includes('/api/cart/items/ci1') && (init as RequestInit)?.method === 'DELETE',
      ),
    ).toBe(true);
  });

  it('空购物车 → 空态 + 去逛逛', async () => {
    mockFetch({ '/api/cart': () => json(cart([])) });
    renderCart();
    expect(await screen.findByText(/购物车还是空的/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /去逛逛/ }));
    expect(await screen.findByText('PRODUCTS')).toBeInTheDocument();
  });

  it('数量步进受库存上限钳制（到 max 后禁用）', async () => {
    mockFetch({ '/api/cart': () => json(cart([item({ quantity: 2, stock: 2 })], 798)) });
    renderCart();
    await screen.findByText('云感四件套');
    expect(screen.getByRole('button', { name: 'increase' })).toBeDisabled();
  });

  it('PATCH 失败 → 共享词典错误 toast', async () => {
    mockFetch({
      '/api/cart/items/ci1': () => json({ code: 'INSUFFICIENT_STOCK', message: 'no stock' }, 400),
      '/api/cart': () => json(cart([item()], 399)),
    });
    renderCart();
    await screen.findByText('云感四件套');
    await userEvent.setup().click(screen.getByRole('button', { name: 'increase' }));
    expect(await screen.findByText('库存不足')).toBeInTheDocument();
  });

  it('加载失败 → 错误态 + 重试', async () => {
    let failed = true;
    mockFetch({
      '/api/cart': () => (failed ? json({ code: 'INTERNAL_ERROR', message: 'boom' }, 500) : json(cart([item()], 399))),
    });
    renderCart();
    expect(await screen.findByText('购物车加载失败，请稍后重试')).toBeInTheDocument();
    failed = false;
    await userEvent.setup().click(screen.getByRole('button', { name: /重试/ }));
    expect(await screen.findByText('云感四件套')).toBeInTheDocument();
  });
});
