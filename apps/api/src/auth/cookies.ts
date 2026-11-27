import type { Request, Response } from 'express';

export const REFRESH_COOKIE = 'gm_rt';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/** 生产强制 Secure；非生产可用 COOKIE_SECURE 显式开启，避免只靠 NODE_ENV 推断。 */
export function isCookieSecure(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true';
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isCookieSecure(),
    path: '/api/auth',
    maxAge: THIRTY_DAYS_MS,
  };
}

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, cookieOptions());
}

export function clearRefreshCookie(res: Response): void {
  // Express 文档约定：clearCookie 的 options 不带 maxAge/expires
  const { maxAge: _maxAge, ...rest } = cookieOptions();
  res.clearCookie(REFRESH_COOKIE, rest);
}

export function readRefreshCookie(req: Request): string | null {
  return req.cookies?.[REFRESH_COOKIE] ?? null;
}
