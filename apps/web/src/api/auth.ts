import type { LoginInput, RegisterInput, UserPublic } from '@gm/shared';
import { ApiError, apiFetch, setAccessToken } from './client.js';

interface AuthResponse {
  user: UserPublic;
  accessToken: string;
  expiresIn: number;
}

/** 注册/登录共用：成功后 access token 只进内存（refresh token 只走 gm_rt cookie）。 */
async function handleAuth(path: string, body: RegisterInput | LoginInput): Promise<UserPublic> {
  const res = await apiFetch<AuthResponse>(path, { method: 'POST', json: body });
  if (typeof res?.accessToken !== 'string' || !res.user) {
    // 畸形成功响应：不能把半截状态当登录成功
    throw new ApiError(500, 'INTERNAL_ERROR', 'Malformed auth response');
  }
  setAccessToken(res.accessToken);
  return res.user;
}

export const signUp = (input: RegisterInput): Promise<UserPublic> => handleAuth('/auth/sign-up', input);
export const signIn = (input: LoginInput): Promise<UserPublic> => handleAuth('/auth/sign-in', input);
export const signOutReq = (): Promise<void> => apiFetch('/auth/sign-out', { method: 'POST' });
