import { ConflictException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CredentialsService } from '../src/auth/credentials.service.js';
import { UsersRepository } from '../src/users/users.repository.js';
import { ErrorCodes } from '@gm/shared';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('CredentialsService', () => {
  const prisma: PrismaClient = createTestPrisma();
  const users = new UsersRepository(prisma as never);
  const service = new CredentialsService(users, new PasswordHasher());
  beforeEach(() => resetDb(prisma));
  afterAll(() => prisma.$disconnect());

  it('register 存的是哈希不是明文', async () => {
    const u = await service.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    expect(u.passwordHash).not.toBe('longenough1');
    expect(u.passwordHash).toContain('$'); // scrypt 编码格式
  });

  it('重复邮箱 → AUTH_EMAIL_TAKEN', async () => {
    await service.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    try {
      await service.register({ email: 'a@b.com', password: 'longenough1', name: 'B' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictException);
      expect((e as ConflictException).getResponse()).toMatchObject({ code: ErrorCodes.AUTH_EMAIL_TAKEN });
    }
  });

  it('并发注册撞唯一约束（P2002）也映射 AUTH_EMAIL_TAKEN', async () => {
    await service.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    // 模拟竞态：预检读到 null，create 撞唯一约束
    vi.spyOn(users, 'findByEmail').mockResolvedValue(null);
    try {
      await service.register({ email: 'a@b.com', password: 'longenough1', name: 'B' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictException);
      expect((e as ConflictException).getResponse()).toMatchObject({ code: ErrorCodes.AUTH_EMAIL_TAKEN });
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('verify：错密码 null，对密码返回用户', async () => {
    const u = await service.register({ email: 'a@b.com', password: 'longenough1', name: 'A' });
    expect(await service.verify('a@b.com', 'wrongpass1')).toBeNull();
    expect(await service.verify('nope@b.com', 'longenough1')).toBeNull();
    expect((await service.verify('a@b.com', 'longenough1'))?.id).toBe(u.id);
  });
});
