import { Injectable, InternalServerErrorException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { RefreshTokenError, TokenService } from '@nestjs/authentication';
import { ErrorCodes, type LoginInput, type RegisterInput, type UserPublic } from '@gm/shared';
import type { AuthFacade, AuthResult, AuthTokens } from './auth.facade.js';
import { toUserPublic } from './auth.facade.js';
import { CredentialsService } from './credentials.service.js';
import { PrismaRefreshTokenStore } from './refresh-token.store.js';
import { UsersRepository } from '../users/users.repository.js';

@Injectable()
export class AuthService implements AuthFacade {
  constructor(
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
    private readonly users: UsersRepository,
    private readonly store: PrismaRefreshTokenStore,
  ) {}

  async register(input: RegisterInput): Promise<AuthResult> {
    const user = await this.credentials.register(input);
    return { user: toUserPublic(user), tokens: await this.issue(user.id) };
  }

  async login(input: LoginInput): Promise<AuthResult> {
    const user = await this.credentials.verify(input.email, input.password);
    if (!user) {
      throw new UnauthorizedException({
        code: ErrorCodes.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }
    return { user: toUserPublic(user), tokens: await this.issue(user.id) };
  }

  async refresh(refreshToken: string | null): Promise<AuthTokens> {
    if (!refreshToken) throw this.refreshInvalid();
    let t: { accessToken: string; refreshToken?: string; expiresIn: number };
    try {
      t = await this.tokens.refresh(refreshToken);
    } catch (e) {
      // 仅认证语义失败（未知/过期/复用→整族吊销）映射为 AUTH_REFRESH_INVALID；
      // 基础设施错误（如 DB 故障）原样抛出，不得伪装成登录过期
      if (e instanceof RefreshTokenError) throw this.refreshInvalid();
      throw e;
    }
    // shape 的 INTERNAL_ERROR 兜底必须在 catch 之外，避免被映射成 AUTH_REFRESH_INVALID
    return this.shape(t);
  }

  async logout(refreshToken: string | null): Promise<void> {
    if (!refreshToken) return;
    try {
      await this.tokens.revoke(refreshToken);
    } catch {
      // 已失效的 token 登出是幂等成功
    }
  }

  async getUser(userId: string): Promise<UserPublic> {
    const user = await this.users.findById(userId);
    if (!user) throw new NotFoundException({ code: ErrorCodes.AUTH_UNAUTHENTICATED, message: 'User not found' });
    return toUserPublic(user);
  }

  private async issue(userId: string): Promise<AuthTokens> {
    return this.shape(await this.tokens.issue(userId, { method: 'password', claims: { amr: ['pwd'] } }));
  }

  private shape(t: { accessToken: string; refreshToken?: string; expiresIn: number }): AuthTokens {
    if (!t.refreshToken) {
      throw new InternalServerErrorException({
        code: ErrorCodes.INTERNAL_ERROR,
        message: 'TokenService did not issue a refresh token',
      });
    }
    return { accessToken: t.accessToken, refreshToken: t.refreshToken, expiresIn: t.expiresIn };
  }

  private refreshInvalid(): UnauthorizedException {
    return new UnauthorizedException({
      code: ErrorCodes.AUTH_REFRESH_INVALID,
      message: 'Invalid refresh token',
    });
  }
}
