import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { UserPublic } from '@gm/shared';
import { apiFetch, setAccessToken, tryRefresh } from '../api/client.js';
import { AuthContext, type AuthStatus } from './useAuth.js';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  // 启动静默续期：gm_rt cookie → access token → /me（token 只存内存）
  useEffect(() => {
    void (async () => {
      const ok = await tryRefresh();
      if (!ok) {
        setStatus('guest');
        return;
      }
      try {
        setUser(await apiFetch<UserPublic>('/auth/me'));
        setStatus('authed');
      } catch {
        setAccessToken(null);
        setStatus('guest');
      }
    })();
  }, []);

  const value = useMemo(
    () => ({
      user,
      status,
      async signOut() {
        await apiFetch('/auth/sign-out', { method: 'POST' }).catch(() => undefined);
        setAccessToken(null);
        setUser(null);
        setStatus('guest');
      },
    }),
    [user, status],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
