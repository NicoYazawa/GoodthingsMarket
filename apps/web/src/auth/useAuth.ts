import { createContext, useContext } from 'react';
import type { UserPublic } from '@gm/shared';

export type AuthStatus = 'loading' | 'authed' | 'guest';

export interface AuthContextValue {
  user: UserPublic | null;
  status: AuthStatus;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
