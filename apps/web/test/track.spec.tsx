import { beforeEach, describe, expect, it, vi } from 'vitest';
import { trackEvent } from '../src/lib/track.js';
import { setAccessToken } from '../src/api/client.js';
import { resetTrackingForTests, setTrackingAuthResolved } from '../src/lib/track.js';

interface Recorded {
  url: string;
  init?: RequestInit;
}

function mockFetch(impl?: () => Promise<Response>) {
  const calls: Recorded[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    calls.push({ url: String(input), init: init ?? undefined });
    if (impl) return impl();
    return new Response(JSON.stringify({ id: 'e1' }), { status: 201, headers: { 'Content-Type': 'application/json' } });
  });
  return calls;
}

function bodyOf(call: Recorded): Record<string, unknown> {
  return JSON.parse(String(call.init?.body)) as Record<string, unknown>;
}

beforeEach(() => {
  vi.restoreAllMocks();
  setAccessToken(null);
  resetTrackingForTests();
  setTrackingAuthResolved();
});

describe('trackEvent', () => {
  it('游客（无 access token）→ /events/track-public，body 透传事件', () => {
    const calls = mockFetch();
    trackEvent({ type: 'PRODUCT_VIEW', source: 'DIRECT', productId: 'p1' });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toContain('/events/track-public');
    expect(bodyOf(calls[0]!)).toMatchObject({ type: 'PRODUCT_VIEW', source: 'DIRECT', productId: 'p1' });
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBeNull();
  });

  it('登录用户 → /events/track + Bearer token', () => {
    setAccessToken('token-1');
    const calls = mockFetch();
    trackEvent({ type: 'SEARCH', source: 'STANDARD', query: '蓝牙耳机', metadata: { resultCount: 2 } });
    expect(calls[0]?.url).toContain('/events/track');
    expect(calls[0]?.url).not.toContain('track-public');
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe('Bearer token-1');
    expect(bodyOf(calls[0]!)).toMatchObject({ query: '蓝牙耳机', metadata: { resultCount: 2 } });
  });

  it('埋点失败静默（不抛错、不影响调用方）', async () => {
    setAccessToken(null);
    mockFetch(() => Promise.reject(new Error('network down')));
    expect(() => trackEvent({ type: 'PRODUCT_VIEW', source: 'DIRECT', productId: 'p1' })).not.toThrow();
    await Promise.resolve();
  });
  it('鉴权恢复前的事件先排队，恢复后按当前登录态发送（避免首事件错发游客端点）', async () => {
    resetTrackingForTests();
    const calls = mockFetch();
    trackEvent({ type: 'PRODUCT_VIEW', source: 'DIRECT', productId: 'p1' });
    expect(calls).toHaveLength(0); // 尚未恢复，排队中
    setAccessToken('token-queued');
    setTrackingAuthResolved();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toContain('/events/track');
    expect(calls[0]?.url).not.toContain('track-public');
    expect(new Headers(calls[0]?.init?.headers).get('Authorization')).toBe('Bearer token-queued');
  });
});
