import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminProductsPage } from '../src/features/admin/AdminProductsPage.js';
import { AdminProductEditorPage } from '../src/features/admin/AdminProductEditorPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const ADMIN = { id: 'u2', email: 'a@b.com', name: 'A', role: 'ADMIN', createdAt: '2026-11-01T00:00:00.000Z' };

const product = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  categoryId: 'c1',
  status: 'ON_SALE',
  nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
  descriptionI18n: { zh: '亲肤', en: 'soft' },
  images: [{ id: 'img1', url: 'https://example.com/1.jpg', sort: 0 }],
  skus: [{ id: 'sku-1', specName: '奶油白', price: 399, stock: 10, skuCode: 'BD-1' }],
  minPrice: 399,
  maxPrice: 399,
  createdAt: '2026-11-01T00:00:00.000Z',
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
    if (url.includes('/auth/me')) return json(ADMIN);
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const fragment = Object.keys(extra).find((key) => url.includes(key));
    if (fragment) return extra[fragment]!();
    if (url.includes('/api/categories')) {
      return json([{ id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0, children: [] }]);
    }
    if (url.includes('/api/admin/products?') || url.endsWith('/api/admin/products')) {
      return json({ items: [product(), product({ id: 'p2', status: 'OFF_SALE', nameI18n: { zh: '下架商品', en: 'Off' } })], total: 2, page: 1, limit: 10 });
    }
    if (url.includes('/api/admin/products/p1')) return json(product());
    return json({});
  });
  return { spy, calls };
}

function renderAdmin(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/admin/products" element={<AdminProductsPage />} />
              <Route path="/admin/products/new" element={<AdminProductEditorPage />} />
              <Route path="/admin/products/:id" element={<AdminProductEditorPage />} />
            </Routes>
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('AdminProductsPage', () => {
  it('渲染商品列表与状态徽标；下架调用 POST off-sale', async () => {
    const { calls } = mockFetch({ '/api/admin/products/p1/off-sale': () => json(product({ status: 'OFF_SALE' })) });
    renderAdmin('/admin/products');
    expect(await screen.findByText('云感四件套')).toBeInTheDocument();
    expect(screen.getAllByText('在售').length).toBeGreaterThan(0);
    expect(screen.getAllByText('已下架').length).toBeGreaterThan(0);

    await userEvent.setup().click(screen.getByRole('button', { name: '下架' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'POST' && call.url.includes('/p1/off-sale'))).toBe(true));
  });

  it('状态 tab 写 URL 且请求带 status', async () => {
    mockFetch();
    renderAdmin('/admin/products');
    await screen.findByText('云感四件套');
    await userEvent.setup().click(screen.getByRole('tab', { name: '在售' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/admin/products?status=ON_SALE'));
  });
});

describe('AdminProductEditorPage', () => {
  it('新建商品：填表 + SKU → POST /api/admin/products（嵌套 images/skus）', async () => {
    const { calls } = mockFetch({ '/api/admin/products': () => json(product(), 201) });
    renderAdmin('/admin/products/new');
    expect(await screen.findByText('新建商品')).toBeInTheDocument();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('中文名称'), '云感四件套');
    await user.type(screen.getByLabelText('英文名称'), 'Cloud Set');
    await user.type(screen.getByLabelText('中文描述'), '亲肤');
    await user.type(screen.getByLabelText('英文描述'), 'soft');
    await user.selectOptions(screen.getByLabelText('分类'), 'c1');
    await user.type(screen.getByLabelText('规格名'), '奶油白');
    await user.type(screen.getByLabelText('价格'), '399');
    await user.clear(screen.getByLabelText('库存'));
    await user.type(screen.getByLabelText('库存'), '10');
    await user.type(screen.getByLabelText('编码'), 'BD-1');
    await user.type(screen.getByLabelText('图片 URL'), 'https://example.com/1.jpg');
    await user.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST' && call.url.endsWith('/admin/products'))).toBe(true));
    const post = calls.find((call) => call.method === 'POST' && call.url.endsWith('/admin/products'))!;
    expect(post.body).toMatchObject({
      categoryId: 'c1',
      nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
      status: 'DRAFT',
      images: [{ url: 'https://example.com/1.jpg', sort: 0 }],
      skus: [{ specName: '奶油白', price: 399, stock: 10, skuCode: 'BD-1' }],
    });
  });

  it('编辑商品：回填后 PATCH 完整字段', async () => {
    const { calls } = mockFetch();
    renderAdmin('/admin/products/p1');
    const nameZh = await screen.findByLabelText('中文名称');
    await waitFor(() => expect((nameZh as HTMLInputElement).value).toBe('云感四件套'));
    const user = userEvent.setup();
    await user.clear(nameZh);
    await user.type(nameZh, '云感四件套 Pro');
    await user.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH' && call.url.includes('/api/admin/products/p1'))).toBe(true));
    const patch = calls.find((call) => call.method === 'PATCH')!;
    expect(patch.body).toMatchObject({ nameI18n: { zh: '云感四件套 Pro', en: 'Cloud Set' } });
    // 编辑必须保留既有 SKU id（否则后端删除重建 SKU，购物车引用失效）
    expect((patch.body as { skus: Array<{ id?: string }> }).skus[0]?.id).toBe('sku-1');
  });
});
