import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlpPage } from '../src/features/plp/PlpPage.js';
import { PdpPage } from '../src/features/pdp/PdpPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';
import { resetTrackingForTests } from '../src/lib/track.js';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const PRODUCT = {
  id: 'p1',
  categoryId: 'c1',
  nameI18n: { zh: '蓝牙耳机', en: 'Earbuds' },
  descriptionI18n: { zh: '降噪', en: 'anc' },
  images: [{ id: 'img1', url: 'https://example.com/1.jpg', sort: 0 }],
  skus: [{ id: 'sku-1', specName: '标准版', price: 199, stock: 5, skuCode: 'BT-1' }],
  minPrice: 199,
  maxPrice: 199,
  createdAt: '2026-11-01T00:00:00.000Z',
};

function mockFetch() {
  const events: Array<Record<string, unknown>> = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) return json({ code: 'AUTH_UNAUTHENTICATED' }, 401);
    if (url.includes('/auth/me')) return json({ code: 'AUTH_UNAUTHENTICATED' }, 401);
    if (url.includes('/events/track')) {
      events.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return json({ id: 'e1' }, 201);
    }
    if (url.includes('/categories')) {
      return json([{ id: 'c1', slug: 'digital', nameI18n: { zh: '数码', en: 'Digital' }, sort: 0, children: [] }]);
    }
    if (url.includes('/products/p1')) return json(PRODUCT);
    if (url.includes('/products')) return json({ items: [PRODUCT], total: 1, page: 1, limit: 12 });
    return json({});
  });
  return events;
}

function renderApp(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/products" element={<PlpPage />} />
              <Route path="/products/:id" element={<PdpPage />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  resetTrackingForTests();
});

describe('tracking integration', () => {
  it('PLP：带 ?q= 搜索上报 SEARCH（含 resultCount），点击商品卡上报 PRODUCT_CLICK', async () => {
    const events = mockFetch();
    renderApp('/products?q=耳机');
    expect(await screen.findByText('蓝牙耳机')).toBeInTheDocument();
    await waitFor(() => expect(events.some((event) => event.type === 'SEARCH')).toBe(true));
    const search = events.find((event) => event.type === 'SEARCH')!;
    expect(search).toMatchObject({ source: 'STANDARD', query: '耳机', metadata: { resultCount: 1 } });

    await userEvent.setup().click(screen.getByRole('link', { name: /蓝牙耳机/ }));
    await waitFor(() =>
      expect(events.some((event) => event.type === 'PRODUCT_CLICK' && event.productId === 'p1')).toBe(true),
    );
  });

  it('PDP：进入商品详情上报 PRODUCT_VIEW', async () => {
    const events = mockFetch();
    renderApp('/products/p1');
    expect((await screen.findAllByText('蓝牙耳机')).length).toBeGreaterThan(0);
    await waitFor(() =>
      expect(events.some((event) => event.type === 'PRODUCT_VIEW' && event.productId === 'p1')).toBe(true),
    );
  });
});
