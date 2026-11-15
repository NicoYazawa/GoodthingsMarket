import { StrictMode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from '../src/components/layout/Header.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';
import { i18n } from '../src/i18n/index.js';

function LocationProbe() {
  const location = useLocation();
  return (
    <span data-testid="location">
      {location.pathname}
      {location.search}
    </span>
  );
}

function renderHeader({ strict = false }: { strict?: boolean } = {}) {
  const tree = (
    <MemoryRouter>
      <AuthProvider>
        <ToastProvider>
          <Header />
          <LocationProbe />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

function unauthorized(): Response {
  return new Response(JSON.stringify({ code: 'AUTH_UNAUTHENTICATED' }), {
    status: 401,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  // 静默续期走 fetch：mock 401 落 guest，防真实网络请求
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => unauthorized());
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (i18n.language !== 'zh-CN') await i18n.changeLanguage('zh-CN');
});

describe('Header', () => {
  it('游客看到登录/注册链接；语言切换改 i18n 语言', async () => {
    renderHeader();
    expect(screen.getByRole('link', { name: '登录' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '注册' })).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /语言|language/i }));
    await waitFor(() => expect(i18n.language).toBe('en-US'));
    await user.click(screen.getByRole('button', { name: /language/i }));
    await waitFor(() => expect(i18n.language).toBe('zh-CN'));
  });

  it('搜索回车写 /products?q=；AI 入口弹 toast', async () => {
    renderHeader();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('搜索'), '杯子{Enter}');
    expect(screen.getByTestId('location').textContent).toBe('/products?q=%E6%9D%AF%E5%AD%90');
    await user.click(screen.getByRole('button', { name: /AI 导购/ }));
    expect(await screen.findByRole('status')).toHaveTextContent('AI 导购将在里程碑 6 开放');
  });

  it('StrictMode 下启动只发起一次 refresh（refresh token 轮换复用会吊销 token family）', async () => {
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockClear();
    renderHeader({ strict: true });
    await waitFor(() => expect(screen.getByRole('link', { name: '登录' })).toBeInTheDocument());
    const refreshCalls = fetchMock.mock.calls.filter(([input]) => String(input).includes('/auth/refresh'));
    expect(refreshCalls).toHaveLength(1);
  });
});
