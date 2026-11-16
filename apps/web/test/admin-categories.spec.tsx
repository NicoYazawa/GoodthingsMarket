import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminCategoriesPage } from '../src/features/admin/AdminCategoriesPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const ADMIN = { id: 'u2', email: 'a@b.com', name: 'A', role: 'ADMIN', createdAt: '2026-11-01T00:00:00.000Z' };

function json(body: unknown, status = 200): Response {
  return new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

interface Recorded {
  url: string;
  method: string;
  body?: unknown;
}

function mockFetch() {
  const calls: Recorded[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(ADMIN);
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.includes('/api/categories')) {
      return json([
        { id: 'c1', slug: 'home', nameI18n: { zh: '家居', en: 'Home' }, sort: 0, children: [{ id: 'c2', slug: 'bed', nameI18n: { zh: '床品', en: 'Bedding' }, sort: 1, children: [] }] },
      ]);
    }
    if (url.includes('/api/admin/categories') && method === 'DELETE') return new Response(null, { status: 204 });
    if (url.includes('/api/admin/categories')) return json({});
    return json({});
  });
  return { calls };
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/admin/categories']}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/admin/categories" element={<AdminCategoriesPage />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

describe('AdminCategoriesPage', () => {
  it('渲染分类树（缩进子分类）', async () => {
    mockFetch();
    renderPage();
    expect(await screen.findByText('家居')).toBeInTheDocument();
    expect(screen.getByText('床品')).toBeInTheDocument();
    expect(screen.getByText(/home/)).toBeInTheDocument();
  });

  it('新增分类 → POST /api/admin/categories（slug/nameI18n/sort）', async () => {
    const { calls } = mockFetch();
    renderPage();
    await screen.findByText('家居');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /新增分类/ }));
    await user.type(screen.getByLabelText('slug'), 'bedding');
    await user.type(screen.getByLabelText('中文名称'), '床品');
    await user.type(screen.getByLabelText('英文名称'), 'Bedding');
    await user.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST' && call.url.endsWith('/api/admin/categories'))).toBe(true));
    const post = calls.find((call) => call.method === 'POST')!;
    expect(post.body).toMatchObject({ slug: 'bedding', nameI18n: { zh: '床品', en: 'Bedding' }, sort: 0 });
  });

  it('编辑 → PATCH；删除 → DELETE（带确认）', async () => {
    const { calls } = mockFetch();
    renderPage();
    await screen.findByText('家居');
    const user = userEvent.setup();

    await user.click(screen.getAllByRole('button', { name: '编辑' })[0]!);
    const slugInput = screen.getByLabelText('slug') as HTMLInputElement;
    expect(slugInput.value).toBe('home');
    await user.clear(screen.getByLabelText('中文名称'));
    await user.type(screen.getByLabelText('中文名称'), '家居生活');
    await user.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(calls.some((call) => call.method === 'PATCH' && call.url.includes('/api/admin/categories/c1'))).toBe(true));
    const patch = calls.find((call) => call.method === 'PATCH')!;
    expect(patch.body).toMatchObject({ parentId: null, nameI18n: { zh: '家居生活' } });

    await user.click(screen.getAllByRole('button', { name: '删除' })[0]!);
    await waitFor(() => expect(calls.some((call) => call.method === 'DELETE' && call.url.includes('/api/admin/categories/c1'))).toBe(true));
  });
});
