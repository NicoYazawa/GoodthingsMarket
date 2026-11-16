import type { TrackEventInput } from '@gm/shared';
import { API_BASE, getAccessToken } from '../api/client.js';

let authResolved = false;
const pending: TrackEventInput[] = [];

/** AuthProvider 启动期会话恢复完成后调用：此前的事件先排队，避免游客端点误记 userId。 */
export function setTrackingAuthResolved(): void {
  authResolved = true;
  while (pending.length > 0) send(pending.shift()!);
}

function send(input: TrackEventInput): void {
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

/**
 * 统一行为埋点：fire-and-forget，失败静默（不得阻塞/打断用户操作）。
 * 登录用户走鉴权端点（服务端记录 userId），游客走公开端点。
 */
export function trackEvent(input: TrackEventInput): void {
  if (!authResolved) {
    pending.push(input);
    return;
  }
  send(input);
}

/** 仅供测试：重置模块状态。 */
export function resetTrackingForTests(): void {
  authResolved = false;
  pending.length = 0;
}