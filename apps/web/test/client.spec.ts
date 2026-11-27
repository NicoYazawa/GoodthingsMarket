import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch, apiFetchAuthed, setAccessToken, tryRefresh } from '../src/api/client.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  setAccessToken(null);
  vi.restoreAllMocks();
});

describe('apiFetch', () => {
  it('成功返回 JSON；204 返回 undefined；携带 Bearer 与 credentials', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ ok: 1 }));
    setAccessToken('t-123');
    const data = await apiFetch<{ ok: number }>('/products');
    expect(data).toEqual({ ok: 1 });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/products');
    expect(init.credentials).toBe('include');
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer t-123');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 204 }));
    expect(await apiFetch('/auth/sign-out', { method: 'POST' })).toBeUndefined();
  });

  it('错误信封 → ApiError{status, code}；无信封兜底 INTERNAL_ERROR', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ code: 'PRODUCT_NOT_FOUND', message: 'gone' }, 404),
    );
    const err = (await apiFetch('/products/x').catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(404);
    expect(err.code).toBe('PRODUCT_NOT_FOUND');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse('oops', 500));
    const err2 = (await apiFetch('/x').catch((e: unknown) => e)) as ApiError;
    expect(err2.code).toBe('INTERNAL_ERROR');
  });

  it('tryRefresh：畸形响应体不写 token 且返回 false', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ nope: 1 }));
    expect(await tryRefresh()).toBe(false);
    expect(
      await (async () => {
        vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ accessToken: 'fresh' }));
        return tryRefresh();
      })(),
    ).toBe(true);
  });

  it('apiFetchAuthed：401 → refresh → 重试一次成功', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ code: 'AUTH_UNAUTHENTICATED' }, 401)) // 原请求
      .mockResolvedValueOnce(jsonResponse({ accessToken: 'fresh', expiresIn: 900 })) // refresh
      .mockResolvedValueOnce(jsonResponse({ items: [] })); // 重试
    const data = await apiFetchAuthed<{ items: unknown[] }>('/cart');
    expect(data.items).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    // refresh 之后的重试带上了新 token
    const retryCall = fetchMock.mock.calls[2];
    expect(retryCall).toBeDefined();
    const retryInit = retryCall![1] as RequestInit;
    expect((retryInit.headers as Headers).get('Authorization')).toBe('Bearer fresh');
  });

  it('并发 401 只刷新一次，避免 refresh token 复用吊销整族', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ code: 'AUTH_UNAUTHENTICATED' }, 401))
      .mockResolvedValueOnce(jsonResponse({ code: 'AUTH_UNAUTHENTICATED' }, 401))
      .mockResolvedValueOnce(jsonResponse({ accessToken: 'fresh', expiresIn: 900 }))
      .mockResolvedValueOnce(jsonResponse({ items: [1] }))
      .mockResolvedValueOnce(jsonResponse({ items: [2] }));

    const [first, second] = await Promise.all([
      apiFetchAuthed<{ items: number[] }>('/cart'),
      apiFetchAuthed<{ items: number[] }>('/addresses'),
    ]);

    expect(first.items).toEqual([1]);
    expect(second.items).toEqual([2]);
    // 2 个原请求 + 1 次续期 + 2 次重试；若没有单飞会是 6 次
    expect(fetchMock).toHaveBeenCalledTimes(5);
    const refreshCalls = fetchMock.mock.calls.filter((call) => String(call[0]).includes('/auth/refresh'));
    expect(refreshCalls).toHaveLength(1);
  });
});
