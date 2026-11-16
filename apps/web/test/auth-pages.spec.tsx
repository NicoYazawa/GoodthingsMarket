import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from '../src/features/auth/LoginPage.js';
import { RegisterPage } from '../src/features/auth/RegisterPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';
import { getAccessToken, setAccessToken } from '../src/api/client.js';

const USER = { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** 按 URL 片段路由 fetch；未匹配的请求返回 204。 */
function mockFetch(handlers: Record<string, () => Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input);
    const fragment = Object.keys(handlers).find((key) => url.includes(key));
    return fragment ? handlers[fragment]!() : new Response(null, { status: 204 });
  });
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

function renderWithProviders(page: 'login' | 'register', initial?: string) {
  const Page = page === 'login' ? LoginPage : RegisterPage;
  return render(
    <MemoryRouter initialEntries={[initial ?? `/${page}`]}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ToastProvider>
            <Page />
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

const guestBoot = { '/auth/refresh': () => json({ code: 'AUTH_UNAUTHENTICATED' }, 401) };
const authSuccess = { '/auth/sign-in': () => json({ accessToken: 't1', expiresIn: 900, user: USER }) };

async function fillAndSubmitLogin() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/邮箱|email/i), 'a@b.com');
  await user.type(screen.getByLabelText(/密码|password/i), 'longenough1');
  await user.click(screen.getByRole('button', { name: /登录|sign in/i }));
  return user;
}

beforeEach(() => {
  setAccessToken(null);
  vi.restoreAllMocks();
});

describe('LoginPage', () => {
  it('校验错误展示；登录成功写入内存 token、不落 localStorage 并回跳', async () => {
    const fetchMock = mockFetch({ ...guestBoot, ...authSuccess });
    renderWithProviders('login');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /登录|sign in/i }));
    // 空表单 → 字段级 zod 校验错误（aria-invalid）
    await waitFor(() => expect(screen.getByLabelText(/邮箱|email/i)).toHaveAttribute('aria-invalid', 'true'));

    await fillAndSubmitLogin();
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/'));
    expect(screen.getByLabelText(/邮箱|email/i)).not.toHaveAttribute('aria-invalid', 'true');

    // 提交了正确的请求体
    const signInCall = fetchMock.mock.calls.find(([input]) => String(input).includes('/auth/sign-in'));
    expect(signInCall).toBeTruthy();
    expect((signInCall![1] as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((signInCall![1] as RequestInit).body))).toMatchObject({
      email: 'a@b.com',
      password: 'longenough1',
    });

    // access token 只在内存；refresh token 只走 httpOnly cookie
    expect(getAccessToken()).toBe('t1');
    expect(JSON.stringify({ ...localStorage })).not.toContain('t1');
  });

  it('站内 redirect 被采纳，外部 redirect 回落首页', async () => {
    mockFetch({ ...guestBoot, ...authSuccess });
    const internal = renderWithProviders('login', '/login?redirect=/products');
    await fillAndSubmitLogin();
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/products'));
    internal.unmount();

    vi.restoreAllMocks();
    setAccessToken(null);
    mockFetch({ ...guestBoot, ...authSuccess });
    renderWithProviders('login', '/login?redirect=https://evil.example/pwn');
    await fillAndSubmitLogin();
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/'));
  });

  it('登录失败：信封错误码 → 共享词典文案', async () => {
    mockFetch({
      ...guestBoot,
      '/auth/sign-in': () => json({ code: 'AUTH_INVALID_CREDENTIALS', message: 'bad' }, 401),
    });
    renderWithProviders('login');
    await fillAndSubmitLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent('邮箱或密码错误');
    expect(getAccessToken()).toBeNull();
  });
});

describe('RegisterPage', () => {
  it('信封错误码 → 共享词典文案', async () => {
    mockFetch({
      ...guestBoot,
      '/auth/sign-up': () => json({ code: 'AUTH_EMAIL_TAKEN', message: 'taken' }, 409),
    });
    renderWithProviders('register');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/昵称|nickname/i), 'A');
    await user.type(screen.getByLabelText(/邮箱|email/i), 'a@b.com');
    await user.type(screen.getByLabelText(/密码|password/i), 'longenough1');
    await user.click(screen.getByRole('button', { name: /创建账号|create account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('该邮箱已注册');
  });
});
