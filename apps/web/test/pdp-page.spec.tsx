import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PdpPage } from '../src/features/pdp/PdpPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { useAuth } from '../src/auth/useAuth.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const product = {
  id: 'p1',
  categoryId: 'c1',
  nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
  descriptionI18n: { zh: '亲肤柔软的床品', en: 'Soft bedding' },
  images: [
    { id: 'i1', url: 'https://img/x.jpg', sort: 0 },
    { id: 'i2', url: 'https://img/y.jpg', sort: 1 },
  ],
  skus: [
    { id: 's1', specName: '奶油白/1.8m', price: 399, stock: 48, skuCode: 'A' },
    { id: 's2', specName: '奶油白/2.0m', price: 459, stock: 0, skuCode: 'B' },
    { id: 's3', specName: '雾霾蓝/1.8m', price: 399, stock: 3, skuCode: 'C' },
  ],
  minPrice: 399,
  maxPrice: 459,
  createdAt: '2026-11-01T00:00:00.000Z',
  status: 'ON_SALE',
};

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** 按 URL 片段路由 fetch；未匹配返回 204。默认游客（refresh 401）。 */
function mockFetch(handlers: Record<string, () => Response> = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/api/products/p1')) return json(product);
    const fragment = Object.keys(handlers).find((key) => url.includes(key));
    if (fragment) return handlers[fragment]!();
    return json({ code: 'AUTH_UNAUTHENTICATED' }, 401);
  });
}

function StatusProbe() {
  const { status } = useAuth();
  return <span data-testid="auth-status">{status}</span>;
}

function renderPdp() {
  return render(
    <MemoryRouter initialEntries={['/products/p1']}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/products/:id" element={<PdpPage />} />
              <Route path="/login" element={<div>LOGIN ROUTE</div>} />
            </Routes>
            <StatusProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

async function selectFirstSku() {
  const user = userEvent.setup();
  await user.click(screen.getByRole('radio', { name: '奶油白' }));
  await user.click(screen.getByRole('radio', { name: '1.8m' }));
  return user;
}

beforeEach(() => vi.restoreAllMocks());

describe('PdpPage', () => {
  it('渲染标题与价格；选完 SKU 出现库存；游客加购跳登录', async () => {
    mockFetch();
    renderPdp();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: '云感四件套' })).toBeInTheDocument(),
    );
    // 未选 SKU 前展示最低价
    expect(screen.getByText('399.00')).toBeInTheDocument();

    const user = await selectFirstSku();
    expect(await screen.findByText(/现货 48 件/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /加入购物车/ }));
    expect(await screen.findByText('LOGIN ROUTE')).toBeInTheDocument();
  });

  it('登录用户加购：POST /api/cart/items 并 toast 提示', async () => {
    const cartBodies: unknown[] = [];
    const fetchMock = mockFetch({
      '/auth/refresh': () => json({ accessToken: 't1', expiresIn: 900 }),
      '/auth/me': () => json(USER),
      '/api/cart/items': () => {
        return json({ items: [], totalAmount: 0 }, 201);
      },
    });
    // 记录加购请求体
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).includes('/api/cart/items') && init?.body) {
        cartBodies.push(JSON.parse(String(init.body)));
      }
      return original(input, init);
    });

    renderPdp();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: '云感四件套' })).toBeInTheDocument(),
    );
    await waitFor(() => expect(screen.getByTestId('auth-status').textContent).toBe('authed'));

    const user = await selectFirstSku();
    await user.click(screen.getByRole('button', { name: /加入购物车/ }));

    await waitFor(() => expect(screen.getByText('已加入购物车')).toBeInTheDocument());
    expect(cartBodies).toEqual([{ skuId: 's1', quantity: 1 }]);
  });
});
