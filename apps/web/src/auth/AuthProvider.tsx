import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { LoginInput, RegisterInput, UserPublic } from '@gm/shared';
import { apiFetch, setAccessToken, tryRefresh } from '../api/client.js';
import { signIn as signInRequest, signOutReq, signUp as signUpRequest } from '../api/auth.js';
import { AuthContext, type AuthStatus } from './useAuth.js';
import { setTrackingAuthResolved } from '../lib/track.js';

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
        // 续期成功但 /me 失败：不在这里清 token（可能已有并发的登录动作写入新 token）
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
  // 登录/登出会推进 epoch；启动恢复的结果只在 epoch 未变化时落地，防慢 refresh 覆盖新会话
  const epochRef = useRef(0);
  // 用户态切换时清空服务端状态缓存（购物车/地址/订单按用户隔离），防跨用户数据泄漏
  const queryClient = useQueryClient();

  // 启动静默续期：gm_rt cookie → access token → /me（token 只存内存）
  useEffect(() => {
    let cancelled = false;
    const epoch = epochRef.current;
    void bootSession().then((booted) => {
      if (cancelled || epoch !== epochRef.current) return;
      setUserState(booted);
      setStatus(booted ? 'authed' : 'guest');
      setTrackingAuthResolved();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setUser = useCallback(
    (next: UserPublic) => {
      epochRef.current += 1;
      queryClient.clear();
      setUserState(next);
      setStatus('authed');
    },
    [queryClient],
  );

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
        epochRef.current += 1;
        await signOutReq().catch(() => undefined);
        setAccessToken(null);
        queryClient.clear();
        setUserState(null);
        setStatus('guest');
      },
    }),
    [user, status, setUser, queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}