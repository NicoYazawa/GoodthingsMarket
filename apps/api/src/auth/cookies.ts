import type { Request, Response } from 'express';

export const REFRESH_COOKIE = 'gm_rt';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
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
