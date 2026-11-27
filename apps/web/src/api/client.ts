import { ErrorCodes } from '@gm/shared';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api';
export const API_BASE = BASE;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let accessToken: string | null = null;
export function setAccessToken(token: string | null): void {
  accessToken = token;
}
export function getAccessToken(): string | null {
  return accessToken;
}

export interface ApiFetchInit extends RequestInit {
  json?: unknown;
}

async function doFetch<T>(path: string, init: ApiFetchInit, retry: boolean): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (res.ok) return body as T;

  const envelope = (body ?? {}) as { code?: string; message?: string; details?: unknown };
  if (res.status === 401 && retry) {
    const refreshed = await tryRefresh();
    if (refreshed) return doFetch<T>(path, init, false);
  }
  throw new ApiError(
    res.status,
    envelope.code ?? (res.status === 401 ? ErrorCodes.AUTH_UNAUTHENTICATED : ErrorCodes.INTERNAL_ERROR),
    envelope.message ?? res.statusText,
    envelope.details,
  );
}

// 并发 401 必须共用一次续期：后端 refresh token 轮换后，重复提交旧 cookie 会被判定为复用并吊销整族
let refreshInFlight: Promise<boolean> | null = null;

/** 静默续期：gm_rt cookie 换新 access token。失败即游客态。 */
export function tryRefresh(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
        if (!res.ok) return false;
        const body = (await res.json()) as { accessToken?: unknown };
        if (typeof body.accessToken !== 'string') return false; // 畸形体不当作刷新成功
        setAccessToken(body.accessToken);
        return true;
      } catch {
        return false;
      }
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export function apiFetch<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  return doFetch<T>(path, init, false);
}

export function apiFetchAuthed<T>(path: string, init: ApiFetchInit = {}): Promise<T> {
  return doFetch<T>(path, init, true);
}
