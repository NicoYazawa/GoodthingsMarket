import type { LoginInput, RegisterInput, UserPublic } from '@gm/shared';
import type { User } from '../generated/prisma/client.js';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthResult {
  user: UserPublic;
  tokens: AuthTokens;
}

export interface AuthFacade {
  register(input: RegisterInput): Promise<AuthResult>;
  login(input: LoginInput): Promise<AuthResult>;
  refresh(refreshToken: string | null): Promise<AuthTokens>;
  logout(refreshToken: string | null): Promise<void>;
  getUser(userId: string): Promise<UserPublic>;
}

export const AUTH_FACADE = Symbol('AUTH_FACADE');

export function toUserPublic(user: User): UserPublic {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}
