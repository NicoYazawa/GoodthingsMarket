import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssistantPage } from '../src/features/assistant/AssistantPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const CUSTOMER = { id: 'u1', email: 'c@b.com', name: 'C', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

interface Recorded {
  url: string;
  method: string;
  body?: unknown;
}

function mockFetch(chatResponse: () => Response) {
  const calls: Recorded[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(CUSTOMER);
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (url.includes('/assistant/chat')) return chatResponse();
    return json({});
  });
  return calls;
}

function renderAssistant() {
  return render(
    <MemoryRouter initialEntries={['/assistant']}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/assistant" element={<AssistantPage />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => vi.restoreAllMocks());

describe('AssistantPage', () => {
  it('发送需求 → POST /assistant/chat 并渲染推荐商品卡（名称/理由）', async () => {
    const calls = mockFetch(() =>
      json({
        reply: '为你找到 1 款通勤耳机',
        products: [
          {
            productId: 'p2',
            name: '蓝牙耳机',
            price: 199,
            imageUrl: null,
            reason: '200 元以内、适合通勤',
            link: '/products/p2',
          },
        ],
        fallback: false,
        query: '蓝牙耳机',
      }),
    );
    renderAssistant();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('需求描述'), '200元以内蓝牙耳机');
    await user.click(screen.getByRole('button', { name: '发送' }));

    await waitFor(() => expect(calls.some((call) => call.method === 'POST' && call.url.includes('/assistant/chat'))).toBe(true));
    const post = calls.find((call) => call.method === 'POST')!;
    expect(post.body).toEqual({ message: '200元以内蓝牙耳机', locale: 'zh' });
    expect(screen.getByText('蓝牙耳机')).toBeInTheDocument();
    expect(screen.getByText('200 元以内、适合通勤')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /蓝牙耳机/ })).toHaveAttribute('href', '/products/p2');
  });

  it('降级响应 → 展示「AI 暂不可用」提示 + 普通搜索结果', async () => {
    mockFetch(() =>
      json({
        reply: 'AI 暂不可用，以下为普通搜索结果',
        products: [{ productId: 'p2', name: '蓝牙耳机', price: 199, imageUrl: null, reason: '符合你的需求', link: '/products/p2' }],
        fallback: true,
        query: '蓝牙耳机',
      }),
    );
    renderAssistant();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('需求描述'), '蓝牙耳机');
    await user.click(screen.getByRole('button', { name: '发送' }));

    expect((await screen.findAllByText(/AI 暂不可用/)).length).toBeGreaterThan(0);

    expect(screen.getAllByText('蓝牙耳机').length).toBeGreaterThan(1);
  });
  it('限流 429 → 共享词典错误 toast', async () => {
    mockFetch(() => json({ code: 'ASSISTANT_RATE_LIMITED', message: 'too many' }, 429));
    renderAssistant();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('需求描述'), '蓝牙耳机');
    await user.click(screen.getByRole('button', { name: '发送' }));
    expect(await screen.findByText('AI 导购请求过于频繁，请稍后再试')).toBeInTheDocument();
  });
});