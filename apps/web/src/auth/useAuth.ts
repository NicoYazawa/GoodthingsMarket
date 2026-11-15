import { createContext, useContext } from 'react';
import type { LoginInput, RegisterInput, UserPublic } from '@gm/shared';

export type AuthStatus = 'loading' | 'authed' | 'guest';

export interface AuthContextValue {
  user: UserPublic | null;
  status: AuthStatus;
  /** 直接写回用户（登录/注册之外的场景，如 T4 表单提交成功后由 signIn 内部调用） */
  setUser: (user: UserPublic) => void;
  signIn: (input: LoginInput) => Promise<UserPublic>;
  signUp: (input: RegisterInput) => Promise<UserPublic>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
