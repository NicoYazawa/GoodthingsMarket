import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminGuard } from '../src/features/admin/AdminGuard.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';

const CUSTOMER = { id: 'u1', email: 'c@b.com', name: 'C', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };
const ADMIN = { id: 'u2', email: 'a@b.com', name: 'A', role: 'ADMIN', createdAt: '2026-11-01T00:00:00.000Z' };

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

function mockFetch(user: (() => Response) | null) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/auth/refresh')) {
      return user ? json({ accessToken: 't1', expiresIn: 900 }) : json({ code: 'AUTH_UNAUTHENTICATED' }, 401);
    }
    if (url.includes('/auth/me')) return user ? user() : json({ code: 'AUTH_UNAUTHENTICATED' }, 401);
    return json({});
  });
}

function renderAdmin(initial = '/admin') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>LOGIN PAGE</div>} />
            <Route
              path="/admin"
              element={
                <AdminGuard>
                  <div>ADMIN CONTENT</div>
                </AdminGuard>
              }
            />
          </Routes>
          <LocationProbe />
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('AdminGuard', () => {
  it('游客访问 /admin → 跳登录并带 redirect', async () => {
    mockFetch(null);
    renderAdmin();
    expect(await screen.findByText('LOGIN PAGE')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toBe('/login?redirect=%2Fadmin');
  });

  it('CUSTOMER → 403 提示（不渲染后台内容）', async () => {
    mockFetch(() => json(CUSTOMER));
    renderAdmin();
    expect(await screen.findByText('需要管理员权限')).toBeInTheDocument();
    expect(screen.queryByText('ADMIN CONTENT')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '返回商城' })).toBeInTheDocument();
  });

  it('ADMIN → 渲染后台内容', async () => {
    mockFetch(() => json(ADMIN));
    renderAdmin();
    expect(await screen.findByText('ADMIN CONTENT')).toBeInTheDocument();
  });
});
