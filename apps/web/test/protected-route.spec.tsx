import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '../src/features/auth/ProtectedRoute.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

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

function mockFetch(authed: boolean) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    if (!authed && url.includes('/auth/refresh')) return json({ code: 'AUTH_UNAUTHENTICATED' }, 401);
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    return json({});
  });
}

function renderGuarded(initial: string) {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>LOGIN PAGE</div>} />
            <Route
              path="/secret"
              element={
                <ProtectedRoute>
                  <div>SECRET</div>
                </ProtectedRoute>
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

describe('ProtectedRoute', () => {
  it('游客访问受保护页 → 登录页并带 redirect（含 search）', async () => {
    mockFetch(false);
    renderGuarded('/secret?tab=1');
    expect(await screen.findByText('LOGIN PAGE')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toBe('/login?redirect=%2Fsecret%3Ftab%3D1');
  });

  it('已登录用户渲染受保护内容', async () => {
    mockFetch(true);
    renderGuarded('/secret');
    expect(await screen.findByText('SECRET')).toBeInTheDocument();
  });

  it('启动续期中显示加载态（不闪现登录页）', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>(() => undefined));
    renderGuarded('/secret');
    expect(screen.getByRole('status')).toBeInTheDocument(); // Spinner
    expect(screen.queryByText('LOGIN PAGE')).not.toBeInTheDocument();
  });
});
