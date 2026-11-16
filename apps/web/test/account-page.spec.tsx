import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountPage } from '../src/features/account/AccountPage.js';
import { AuthProvider } from '../src/auth/AuthProvider.js';
import { ToastProvider } from '../src/components/ui/Toast.js';

const USER = { id: 'u1', email: 'a@b.com', name: '阿明', role: 'CUSTOMER', createdAt: '2026-11-01T00:00:00.000Z' };

interface AddressLike {
  id: string;
  receiverName: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  detail: string;
  isDefault: boolean;
}

const address = (over: Partial<AddressLike> = {}): AddressLike => ({
  id: 'a1',
  receiverName: '张三',
  phone: '13800138000',
  province: '浙江省',
  city: '杭州市',
  district: '西湖区',
  detail: '文一西路 100 号',
  isDefault: true,
  ...over,
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

interface Recorded {
  url: string;
  method: string;
  body?: unknown;
}

/** 有状态的地址 API mock：GET 返回内存列表，POST/PATCH/DELETE 修改它。 */
function mockAddressApi(initial: AddressLike[]) {
  const state = [...initial];
  const calls: Recorded[] = [];
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.includes('/auth/refresh')) return json({ accessToken: 't1', expiresIn: 900 });
    if (url.includes('/auth/me')) return json(USER);
    if (!url.includes('/api/addresses')) return json({});
    const body = init?.body ? (JSON.parse(String(init.body)) as AddressLike) : undefined;
    calls.push({ url, method, body });
    if (method === 'POST') {
      const created: AddressLike = { ...(body as AddressLike), id: 'a2' };
      state.push(created);
      return json(created, 201);
    }
    if (method === 'PATCH') {
      const id = url.split('/').pop();
      const index = state.findIndex((item) => item.id === id);
      state[index] = { ...state[index], ...body } as AddressLike;
      return json(state[index]);
    }
    if (method === 'DELETE') {
      const id = url.split('/').pop();
      const index = state.findIndex((item) => item.id === id);
      if (index >= 0) state.splice(index, 1);
      return new Response(null, { status: 204 });
    }
    return json(state);
  });
  return { spy, calls };
}

function renderAccount() {
  return render(
    <MemoryRouter initialEntries={['/account']}>
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ToastProvider>
            <AccountPage />
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

async function fillAddressForm(values: { name: string; phone: string; detail: string }) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('收货人'), values.name);
  await user.type(screen.getByLabelText('手机号'), values.phone);
  await user.type(screen.getByLabelText('省'), '浙江省');
  await user.type(screen.getByLabelText('市'), '杭州市');
  await user.type(screen.getByLabelText('区/县'), '西湖区');
  await user.type(screen.getByLabelText('详细地址'), values.detail);
}

beforeEach(() => vi.restoreAllMocks());

describe('AccountPage', () => {
  it('渲染用户信息与地址列表（默认地址标记）', async () => {
    mockAddressApi([address()]);
    renderAccount();
    expect(await screen.findByText('张三')).toBeInTheDocument();
    expect(screen.getByText(/文一西路 100 号/)).toBeInTheDocument();
    expect(screen.getByText('默认')).toBeInTheDocument();
    expect(screen.getByText('阿明')).toBeInTheDocument();
  });

  it('新增地址：提交 POST /api/addresses 并刷新列表', async () => {
    const { calls } = mockAddressApi([]);
    renderAccount();
    expect(await screen.findByText(/还没有收货地址/)).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /添加新地址/ }));
    await fillAddressForm({ name: '李四', phone: '13900139000', detail: '文一西路 200 号' });
    await user.click(screen.getByRole('button', { name: /保存/ }));
    expect(await screen.findByText('李四')).toBeInTheDocument();
    const post = calls.find((call) => call.method === 'POST');
    expect(post?.body).toMatchObject({
      receiverName: '李四',
      phone: '13900139000',
      province: '浙江省',
      city: '杭州市',
      district: '西湖区',
      detail: '文一西路 200 号',
      isDefault: false,
    });
  });

  it('新增地址表单空提交 → 字段级错误，不发请求', async () => {
    const { calls } = mockAddressApi([]);
    renderAccount();
    await screen.findByText(/还没有收货地址/);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /添加新地址/ }));
    await user.click(screen.getByRole('button', { name: /保存/ }));
    expect((await screen.findAllByText('请填写有效内容')).length).toBeGreaterThan(0);
    expect(calls.some((call) => call.method === 'POST')).toBe(false);
  });

  it('删除确认取消 → 不发 DELETE 请求', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { calls } = mockAddressApi([address()]);
    renderAccount();
    await screen.findByText('张三');
    await userEvent.setup().click(screen.getByRole('button', { name: /删除/ }));
    expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    expect(screen.getByText('张三')).toBeInTheDocument();
  });

  it('编辑与删除地址：PATCH / DELETE 调用并更新列表', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { calls } = mockAddressApi([address()]);
    renderAccount();
    await screen.findByText('张三');
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: /编辑/ }));
    const receiver = screen.getByLabelText('收货人');
    await user.clear(receiver);
    await user.type(receiver, '张三丰');
    await user.click(screen.getByRole('button', { name: /保存/ }));
    expect(await screen.findByText('张三丰')).toBeInTheDocument();
    expect(calls.some((call) => call.method === 'PATCH' && call.url.includes('/api/addresses/a1'))).toBe(true);

    await user.click(screen.getByRole('button', { name: /删除/ }));
    await waitFor(() => expect(screen.getByText(/还没有收货地址/)).toBeInTheDocument());
    expect(calls.some((call) => call.method === 'DELETE' && call.url.includes('/api/addresses/a1'))).toBe(true);
  });
});
