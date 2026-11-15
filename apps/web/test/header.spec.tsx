import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from '../src/components/layout/Header.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';
import { i18n } from '../src/i18n/index.js';

beforeEach(() => {
  // 静默续期走 fetch：mock 401 落 guest，防真实网络请求
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ code: 'AUTH_UNAUTHENTICATED' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => undefined);
});

function renderHeader() {
  return render(
    <MemoryRouter>
      <ToastProvider>
        <AuthProvider>
          <Header />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('Header', () => {
  it('游客看到登录链接；语言切换改 i18n 语言', async () => {
    renderHeader();
    expect(screen.getByText('登录')).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /语言|language/i }));
    await waitFor(() => expect(i18n.language).toBe('en-US'));
    await user.click(screen.getByRole('button', { name: /language/i }));
    await waitFor(() => expect(i18n.language).toBe('zh-CN'));
  });
});
