import type { TrackEventInput } from '@gm/shared';
import { API_BASE, getAccessToken } from '../api/client.js';

/**
 * 统一行为埋点：fire-and-forget，失败静默（不得阻塞/打断用户操作）。
 * 登录用户走鉴权端点（服务端记录 userId），游客走公开端点。
 */
export function trackEvent(input: TrackEventInput): void {
  const token = getAccessToken();
  const path = token ? '/events/track' : '/events/track-public';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  void fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
    keepalive: true,
  }).catch(() => {
    // 埋点失败不影响主流程
  });
}
