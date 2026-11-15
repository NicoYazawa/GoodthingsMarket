import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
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

beforeEach(() => vi.restoreAllMocks());

function renderPlp(initial = '/products') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <Routes>
            <Route path="/products" element={<PlpPage />} />
          </Routes>
        </ToastProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe('PlpPage', () => {
  it('渲染商品与总数；AI tab 为占位', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/categories')) {
        return Response.json([
          { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0, children: [] },
        ]);
      }
      return Response.json({ items: [sample], total: 128, page: 1, limit: 12 });
    });
    renderPlp();
    await waitFor(() => expect(screen.getByText('云感四件套')).toBeInTheDocument());
    expect(screen.getByText(/128/)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('tab', { name: /AI/i }));
    expect(screen.getByText(/里程碑 6|milestone 6/i)).toBeInTheDocument();
  });
});
