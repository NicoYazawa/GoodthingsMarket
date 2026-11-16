import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlpPage } from '../src/features/plp/PlpPage.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const sample = {
  id: 'p1',
  categoryId: 'c1',
  nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
  descriptionI18n: { zh: '亲肤', en: 'soft' },
  images: [{ id: 'i1', url: 'https://img/x.jpg', sort: 0 }],
  skus: [{ id: 's1', specName: '奶油白', price: 399, stock: 10, skuCode: 'BD-1' }],
  minPrice: 399,
  maxPrice: 399,
  createdAt: '2026-11-01T00:00:00.000Z',
};

function LocationProbe() {
  const location = useLocation();
  return (
    <span data-testid="location">
      {location.pathname}
      {location.search}
    </span>
  );
}

beforeEach(() => vi.restoreAllMocks());

function mockApi(productUrls: string[] = []) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/api/categories')) {
      return Response.json([
        { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0, children: [] },
      ]);
    }
    productUrls.push(url);
    return Response.json({ items: [sample], total: 128, page: 1, limit: 12 });
  });
}

function renderPlp(initial = '/products') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <Routes>
            <Route path="/products" element={<PlpPage />} />
          </Routes>
          <LocationProbe />
        </ToastProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('PlpPage', () => {
  it('渲染商品与总数；AI tab 展示 /assistant 入口', async () => {
    mockApi();
    renderPlp();
    await waitFor(() => expect(screen.getByText('云感四件套')).toBeInTheDocument());
    expect(screen.getByText(/128/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('tab', { name: /AI/i }));
    expect(screen.getByText(/描述你的场景/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /AI 导购/ })).toHaveAttribute('href', '/assistant');
  });

  it('排序写回 URL 并重置 page；请求参数随之更新', async () => {
    const productUrls: string[] = [];
    mockApi(productUrls);
    renderPlp('/products?page=2&sort=newest');
    await waitFor(() => expect(screen.getByText('云感四件套')).toBeInTheDocument());
    expect(productUrls.at(-1)).toContain('page=2');

    const user = userEvent.setup();
    await user.selectOptions(screen.getByRole('combobox', { name: '排序' }), 'price_asc');
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/products?sort=price_asc'));
    await waitFor(() => expect(productUrls.at(-1)).toContain('sort=price_asc'));
    expect(productUrls.at(-1)).toContain('page=1');
    expect(productUrls.at(-1)).not.toContain('page=2');
  });

  it('分类筛选写回 URL（重置 page）', async () => {
    mockApi();
    renderPlp('/products?page=3');
    await waitFor(() => expect(screen.getByText('家居')).toBeInTheDocument());
    await userEvent.setup().click(screen.getByRole('button', { name: '家居' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/products?categoryId=c1'));
  });
});