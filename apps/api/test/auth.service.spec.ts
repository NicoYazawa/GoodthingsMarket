import { AuthenticationModule, AuthenticationStorage, PasswordHasher, TokenService } from '@nestjs/authentication';
import { Test } from '@nestjs/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../src/auth/auth.service.js';
import { CredentialsService } from '../src/auth/credentials.service.js';
import { PrismaRefreshTokenStore } from '../src/auth/refresh-token.store.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { ErrorCodes } from '@gm/shared';
import { createTestPrisma, resetDb } from './db.js';

async function makeService() {
  const prisma = createTestPrisma();
  const modRef = await Test.createTestingModule({
    imports: [
      AuthenticationModule.forRoot({
        accessToken: {
          key: 'test-secret-at-least-32-bytes-long-0000',
          issuer: 'goodthings-market',
          audience: 'web',
          ttl: '15m',
        },
      }),
    ],
    providers: [
      { provide: PrismaService, useValue: prisma },
      PrismaRefreshTokenStore,
      UsersRepository,
      CredentialsService,
      PasswordHasher,
      AuthService,
    ],
  }).compile();
  const tokens = modRef.get(TokenService);
  const store = modRef.get(PrismaRefreshTokenStore);
  // Task 7 交接：使用前必须先注册 refreshTokens 存储源
  modRef.get(AuthenticationStorage).registerSource({ refreshTokens: store });
  const auth = new AuthService(modRef.get(CredentialsService), tokens, modRef.get(UsersRepository), store);
  return { auth, store, prisma };
}

describe('AuthService', () => {
  let ctx: Awaited<ReturnType<typeof makeService>>;
  beforeEach(async () => {
    ctx = await makeService();
    await resetDb(ctx.prisma);
  });
  afterAll(async () => { await ctx.prisma.$disconnect(); });

  it('login 返回 access/refresh 且 refresh 可轮换', async () => {
    await ctx.auth.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    const { tokens } = await ctx.auth.login({ email: 'a@b.com', password: 'longenough1' });
    expect(tokens.accessToken).toBeTruthy();
    expect(tokens.refreshToken).toBeTruthy();
    expect(tokens.expiresIn).toBeGreaterThan(0);

    const rotated = await ctx.auth.refresh(tokens.refreshToken);
    expect(rotated.accessToken).toBeTruthy();
    expect(rotated.refreshToken).not.toBe(tokens.refreshToken);
  });

  it('refresh 复用旧 token → AUTH_REFRESH_INVALID 且整族吊销', async () => {
    await ctx.auth.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    const { tokens } = await ctx.auth.login({ email: 'a@b.com', password: 'longenough1' });
    const rotated = await ctx.auth.refresh(tokens.refreshToken); // 轮换一次
    // 旧 token 复用被拒
    await expect(ctx.auth.refresh(tokens.refreshToken)).rejects.toMatchObject({
      response: { code: ErrorCodes.AUTH_REFRESH_INVALID },
    });
    // 轮换出的新 token 也随家族吊销失效（真实断言，而非只用旧 token）
    await expect(ctx.auth.refresh(rotated.refreshToken)).rejects.toMatchObject({
      response: { code: ErrorCodes.AUTH_REFRESH_INVALID },
    });
  });

  it('logout 后 refresh 失效', async () => {
    await ctx.auth.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    const { tokens } = await ctx.auth.login({ email: 'a@b.com', password: 'longenough1' });
    await ctx.auth.logout(tokens.refreshToken);
    await expect(ctx.auth.refresh(tokens.refreshToken)).rejects.toMatchObject({
      response: { code: ErrorCodes.AUTH_REFRESH_INVALID },
    });
  });

  it('refresh(null) → AUTH_REFRESH_INVALID', async () => {
    await expect(ctx.auth.refresh(null)).rejects.toMatchObject({
      response: { code: ErrorCodes.AUTH_REFRESH_INVALID },
    });
  });
});
