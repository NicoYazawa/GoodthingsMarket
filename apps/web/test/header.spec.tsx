import { StrictMode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from '../src/components/layout/Header.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';
import { i18n } from '../src/i18n/index.js';

const USER = { id: 'u1', email: 'a@b.com', name: '阿明', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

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

function renderHeader({ strict = false }: { strict?: boolean } = {}) {
  const tree = (
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ToastProvider>
            <Header />
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

beforeEach(() => {
  // 默认游客：静默续期 mock 401，防真实网络请求
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    json({ code: 'AUTH_UNAUTHENTICATED' }, 401),
  );
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => undefined);
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (i18n.language !== 'zh-CN') await i18n.changeLanguage('zh-CN');
});

describe('Header', () => {
  it('游客看到登录/注册链接、无购物车角标且不请求 /cart；语言切换改 i18n 语言', async () => {
    const fetchMock = vi.mocked(globalThis.fetch);
    renderHeader();
    expect(screen.getByRole('link', { name: '登录' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '注册' })).toBeInTheDocument();
    // 游客不请求购物车，角标隐藏
    await waitFor(() => expect(screen.getByRole('link', { name: '登录' })).toBeInTheDocument());
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/api/cart'))).toBe(false);
    expect(within(screen.getByRole('link', { name: '购物车' })).queryByText('0')).not.toBeInTheDocument();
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

  it('已登录显示用户名、真实角标与下拉菜单（订单/个人中心/退出）', async () => {
    const CART = {
      items: [
        {
          id: 'ci1',
          skuId: 's1',
          quantity: 2,
          specName: '奶油白',
          price: 399,
          stock: 48,
          productId: 'p1',
          nameI18n: { zh: '云感四件套', en: 'Cloud Set' },
          imageUrl: null,
        },
      ],
      totalAmount: 798,
    };
    vi.mocked(globalThis.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
      if (url.includes('/auth/me')) return json(USER);
      if (url.includes('/api/cart')) return json(CART);
      return new Response(null, { status: 204 });
    });
    renderHeader();
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByRole('button', { name: /阿明/ })).toBeInTheDocument());
    await waitFor(() =>
      expect(within(screen.getByRole('link', { name: '购物车' })).getByText('2')).toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: /阿明/ }));
    expect(screen.getByRole('link', { name: '我的订单' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '个人中心' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '退出登录' }));
    await waitFor(() => expect(screen.getByRole('link', { name: '登录' })).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /阿明/ })).not.toBeInTheDocument();
    // 登出后缓存被清空：上一个用户的角标不应残留给游客
    expect(within(screen.getByRole('link', { name: '购物车' })).queryByText('2')).not.toBeInTheDocument();
  });

  it('已登录角标：>99 显示 99+，空购物车隐藏', async () => {
    const cartOf = (quantity: number) =>
      json({
        items:
          quantity > 0
            ? [
                {
                  id: 'ci1',
                  skuId: 's1',
                  quantity,
                  specName: 'x',
                  price: 1,
                  stock: 999,
                  productId: 'p1',
                  nameI18n: { zh: 'x', en: 'x' },
                  imageUrl: null,
                },
              ]
            : [],
        totalAmount: quantity,
      });
    const authedFetch = (quantity: number) =>
      vi.mocked(globalThis.fetch).mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
        if (url.includes('/auth/me')) return json(USER);
        if (url.includes('/api/cart')) return cartOf(quantity);
        return new Response(null, { status: 204 });
      });

    authedFetch(120);
    const first = renderHeader();
    await waitFor(() =>
      expect(within(screen.getByRole('link', { name: '购物车' })).getByText('99+')).toBeInTheDocument(),
    );
    first.unmount();

    authedFetch(0);
    renderHeader();
    await waitFor(() => expect(screen.getByRole('button', { name: /阿明/ })).toBeInTheDocument());
    expect(within(screen.getByRole('link', { name: '购物车' })).queryByText('99+')).not.toBeInTheDocument();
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
