import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HomePage } from '../src/features/home/HomePage.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const sample = {
  id: 'p1',
  categoryId: 'c1',
  nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
  descriptionI18n: { zh: '亲肤', en: 'soft' },
  images: [{ id: 'i1', url: 'https://img/x.jpg', sort: 0 }],
  skus: [{ id: 's1', specName: '奶油白/1.8m', price: 399, stock: 10, skuCode: 'BD-1' }],
  minPrice: 399,
  maxPrice: 399,
  createdAt: '2026-11-01T00:00:00.000Z',
};

beforeEach(() => vi.restoreAllMocks());

describe('HomePage', () => {
  it('渲染 hero、分类行与商品卡', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/categories')) {
        return Response.json([
          { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0, children: [] },
        ]);
      }
      return Response.json({ items: [sample], total: 1, page: 1, limit: 8 });
    });
    render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <ToastProvider>
            <HomePage />
          </ToastProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(screen.getByText(/秋冬生活节|Autumn/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('云感四件套')).toBeInTheDocument());
    expect(screen.getByText('家居')).toBeInTheDocument();
  });
});
