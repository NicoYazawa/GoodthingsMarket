import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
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

/** 按 URL 片段路由 fetch；未匹配返回 401（游客 boot）。 */
function mockFetch(handlers: Record<string, () => Response> = {}, productOverride = product) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/api/products/p1')) return json(productOverride);
    const fragment = Object.keys(handlers).find((key) => url.includes(key));
    if (fragment) return handlers[fragment]!();
    return json({ code: 'AUTH_UNAUTHENTICATED' }, 401);
  });
}

function StatusProbe() {
  const { status } = useAuth();
  return <span data-testid="auth-status">{status}</span>;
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
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('PdpPage', () => {
  it('渲染标题与最低价；默认选中首个有货规格；游客加购跳登录并带 redirect', async () => {
    mockFetch();
    renderPdp();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: '云感四件套' })).toBeInTheDocument(),
    );
    // 未选 SKU 前展示最低价（Ruling：原型与计划测试均要求价格先可见）
    expect(screen.getByText('399.00')).toBeInTheDocument();
    // 信任条图标/文案回归（防止编码损坏）: ✓ / ⏱ / ↺
    expect(screen.getByText('✓ 包邮')).toBeInTheDocument();
    expect(screen.getByText('⏱ 48 小时发货')).toBeInTheDocument();
    expect(screen.getByText('↺ 7 天无理由')).toBeInTheDocument();
    // 默认选中首个有货规格：无需手动选择即可加购，且不再显示未选提示
    expect(screen.queryByText('请先选择规格，选完后即可加入购物车')).not.toBeInTheDocument();
    expect(await screen.findByText(/现货 48 件/)).toBeInTheDocument();
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: /加入购物车/ })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: /加入购物车/ }));
    expect(await screen.findByText('LOGIN ROUTE')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toBe('/login?redirect=%2Fproducts%2Fp1');
  });

  it('规格必选：重复点击已选值不会取消，加购始终可用', async () => {
    mockFetch();
    renderPdp();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: '云感四件套' })).toBeInTheDocument(),
    );
    expect(await screen.findByText(/现货 48 件/)).toBeInTheDocument();
    const user = userEvent.setup();
    // 默认选中 奶油白/1.8m；重复点击已选值不应清空规格
    await user.click(screen.getByRole('radio', { name: '奶油白' }));
    await user.click(screen.getByRole('radio', { name: '1.8m' }));
    expect(screen.getByRole('radio', { name: '奶油白' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: '1.8m' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: /加入购物车/ })).toBeEnabled();
    expect(await screen.findByText(/现货 48 件/)).toBeInTheDocument();
  });

  it('库存三态：无货「补货中」、低库存「仅剩 N 件」、选中价随 SKU 变化', async () => {
    mockFetch();
    renderPdp();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: '云感四件套' })).toBeInTheDocument(),
    );
    const user = userEvent.setup();

    // 雾霾蓝 + 1.8m：stock=3 → 仅剩 3 件
    await user.click(screen.getByRole('radio', { name: '雾霾蓝' }));
    expect(await screen.findByText('仅剩 3 件')).toBeInTheDocument();
    expect(screen.getByText('399.00')).toBeInTheDocument();
    // 信任条图标/文案回归（防止编码损坏）: ✓ / ⏱ / ↺
    expect(screen.getByText('✓ 包邮')).toBeInTheDocument();
    expect(screen.getByText('⏱ 48 小时发货')).toBeInTheDocument();
    expect(screen.getByText('↺ 7 天无理由')).toBeInTheDocument();

    // 奶油白 + 2.0m：stock=0 → 补货中，加购按钮 disabled，价格切到 459
    await user.click(screen.getByRole('radio', { name: '奶油白' }));
    await user.click(screen.getByRole('radio', { name: '2.0m' }));
    expect(await screen.findByText('459.00')).toBeInTheDocument();
    expect(screen.queryByText(/现货 48 件/)).toBeNull();
    expect(screen.getByRole('button', { name: '补货中' })).toBeDisabled();
  });

  it('登录用户加购：POST /api/cart/items 并 toast 提示', async () => {
    const cartBodies: unknown[] = [];
    const fetchMock = mockFetch({
      '/auth/refresh': () => json({ accessToken: 't1', expiresIn: 900 }),
      '/auth/me': () => json(USER),
      '/api/cart/items': () => json({ items: [], totalAmount: 0 }, 201),
    });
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

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /加入购物车/ }));

    await waitFor(() => expect(screen.getByText('已加入购物车')).toBeInTheDocument());
    expect(cartBodies).toEqual([{ skuId: 's1', quantity: 1 }]);
  });

  it('规格切换联动主图；主图容器固定 4:5 不被拉伸留白', async () => {
    const mug = {
      ...product,
      images: [
        { id: 'i1', url: 'https://img/green.jpg', sort: 0 },
        { id: 'i2', url: 'https://img/white.jpg', sort: 1 },
      ],
      skus: [
        { id: 's1', specName: '军绿', price: 69, stock: 38, skuCode: 'G' },
        { id: 's2', specName: '米白', price: 69, stock: 34, skuCode: 'W' },
      ],
    };
    mockFetch({}, mug);
    renderPdp();
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: '云感四件套' })).toBeInTheDocument(),
    );

    const mainImage = screen.getByAltText('云感四件套') as HTMLImageElement;
    expect(mainImage.src).toContain('/green.jpg');
    expect(mainImage.parentElement?.className).toContain('aspect-[4/5]');

    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: '米白' }));
    await waitFor(() =>
      expect((screen.getByAltText('云感四件套') as HTMLImageElement).src).toContain('/white.jpg'),
    );
  });
});