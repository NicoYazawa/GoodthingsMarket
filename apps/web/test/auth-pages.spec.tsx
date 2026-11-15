import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from '../src/features/auth/LoginPage.js';
import { RegisterPage } from '../src/features/auth/RegisterPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';
import { setAccessToken } from '../src/api/client.js';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function renderWithProviders(page: 'login' | 'register') {
  const Page = page === 'login' ? LoginPage : RegisterPage;
  return render(
    <MemoryRouter initialEntries={[`/${page}`]}>
      <AuthProvider>
        <ToastProvider>
          <Page />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  setAccessToken(null);
  vi.restoreAllMocks();
});

describe('LoginPage', () => {
  it('校验错误展示；登录成功收尾', async () => {
    vi.spyOn(globalThis, 'fetch')
      // 启动静默 refresh → 401 → guest 态
      .mockResolvedValueOnce(json({ code: 'AUTH_UNAUTHENTICATED' }, 401))
      // 登录成功
      .mockResolvedValueOnce(
        json({
          accessToken: 't1',
          expiresIn: 900,
          user: { id: 'u1', email: 'a@b.com', name: 'A', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' },
        }),
      );
    renderWithProviders('login');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /登录|sign in/i }));
    // 空表单 → 字段级 zod 校验错误（aria-invalid）
    await waitFor(() => expect(screen.getByLabelText(/邮箱|email/i)).toHaveAttribute('aria-invalid', 'true'));

    await user.type(screen.getByLabelText(/邮箱|email/i), 'a@b.com');
    await user.type(screen.getByLabelText(/密码|password/i), 'longenough1');
    await user.click(screen.getByRole('button', { name: /登录|sign in/i }));
    await waitFor(() =>
      expect(screen.getByLabelText(/邮箱|email/i)).not.toHaveAttribute('aria-invalid', 'true'),
    );
  });
});

describe('RegisterPage', () => {
  it('信封错误码 → 共享词典文案', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({ code: 'AUTH_UNAUTHENTICATED' }, 401))
      .mockResolvedValueOnce(json({ code: 'AUTH_EMAIL_TAKEN', message: 'taken' }, 409));
    renderWithProviders('register');
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/昵称|nickname/i), 'A');
    await user.type(screen.getByLabelText(/邮箱|email/i), 'a@b.com');
    await user.type(screen.getByLabelText(/密码|password/i), 'longenough1');
    await user.click(screen.getByRole('button', { name: /创建账号|create account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('该邮箱已注册');
  });
});
