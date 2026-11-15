import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { LoginInput, RegisterInput, UserPublic } from '@gm/shared';
import { apiFetch, setAccessToken, tryRefresh } from '../api/client.js';
import { signIn as signInRequest, signUp as signUpRequest } from '../api/auth.js';
import { AuthContext, type AuthStatus } from './useAuth.js';

/**
 * 启动期的单飞（single-flight）会话恢复。
 *
 * 后端 refresh token 每次轮换、检测到同一 cookie 被复用会吊销整个 token family；
 * StrictMode 下 effect 会跑两次，若两次并发 refresh 会互相触发复用检测并让会话失效。
 * 因此启动恢复共用同一个 in-flight promise，react 重挂载时复用而不重发。
 */
let bootInFlight: Promise<UserPublic | null> | null = null;

function bootSession(): Promise<UserPublic | null> {
  if (!bootInFlight) {
    bootInFlight = (async () => {
      const ok = await tryRefresh();
      if (!ok) return null;
      try {
        return await apiFetch<UserPublic>('/auth/me');
      } catch {
        setAccessToken(null);
        return null;
      }
    })().finally(() => {
      bootInFlight = null;
    });
  }
  return bootInFlight;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<UserPublic | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  // 启动静默续期：gm_rt cookie → access token → /me（token 只存内存）
  useEffect(() => {
    let cancelled = false;
    void bootSession().then((booted) => {
      if (cancelled) return; // StrictMode 下首次挂载已卸载，丢弃结果即可（promise 仍被复用）
      setUserState(booted);
      setStatus(booted ? 'authed' : 'guest');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setUser = useCallback((next: UserPublic) => {
    setUserState(next);
    setStatus('authed');
  }, []);

  const value = useMemo(
    () => ({
      user,
      status,
      setUser,
      async signIn(input: LoginInput) {
        const authed = await signInRequest(input);
        setUser(authed);
        return authed;
      },
      async signUp(input: RegisterInput) {
        const authed = await signUpRequest(input);
        setUser(authed);
        return authed;
      },
      async signOut() {
        await apiFetch('/auth/sign-out', { method: 'POST' }).catch(() => undefined);
        setAccessToken(null);
        setUserState(null);
        setStatus('guest');
      },
    }),
    [user, status, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
