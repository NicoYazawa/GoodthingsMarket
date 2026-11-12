import type { RefreshTokenRecord } from '@nestjs/authentication';
import { authenticationStoreContract } from '@nestjs/authentication/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaRefreshTokenStore } from '../src/auth/refresh-token.store.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

function record(id: string, over: Partial<RefreshTokenRecord> = {}): RefreshTokenRecord {
  const now = new Date();
  return {
    id,
    familyId: 'fam-1',
    userId: 'user-1',
    createdAt: now,
    expiresAt: new Date(now.getTime() + 60_000),
    familyExpiresAt: new Date(now.getTime() + 3_600_000),
    ...over,
  };
}

describe('PrismaRefreshTokenStore', () => {
  const prisma: PrismaClient = createTestPrisma();

  beforeAll(async () => {
    await resetDb(prisma);
    await prisma.user.create({ data: { id: 'user-1', email: 'a@b.com', passwordHash: 'h', name: 'A' } });
  });
  afterAll(() => prisma.$disconnect());

  const store = () => new PrismaRefreshTokenStore(prisma as never);

  it('markRefreshTokenUsed 并发只有一个 true（条件写）', async () => {
    await resetDb(prisma);
    await prisma.user.create({ data: { id: 'user-1', email: 'a@b.com', passwordHash: 'h', name: 'A' } });
    const s = store();
    await s.saveRefreshToken(record('tok-c'));
    const results = await Promise.all([
      s.markRefreshTokenUsed('tok-c', new Date()),
      s.markRefreshTokenUsed('tok-c', new Date()),
      s.markRefreshTokenUsed('tok-c', new Date()),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('revokeRefreshTokenFamily 覆盖之后写入的同族 token', async () => {
    await resetDb(prisma);
    await prisma.user.create({ data: { id: 'user-1', email: 'a@b.com', passwordHash: 'h', name: 'A' } });
    const s = store();
    await s.revokeRefreshTokenFamily('fam-late');
    await s.saveRefreshToken(record('tok-late', { familyId: 'fam-late' }));
    expect(await s.isRefreshTokenFamilyRevoked('fam-late')).toBe(true);
    expect(await s.getRefreshToken('tok-late')).toBeDefined(); // 记录还在，判定交给 TokenService
  });
});

// 官方契约套件：每个 case 需要全新状态的 store
describe('refreshTokens 契约（官方套件）', () => {
  const prisma: PrismaClient = createTestPrisma();
  afterAll(() => prisma.$disconnect());

  const cases = authenticationStoreContract(
    async () => {
      await resetDb(prisma);
      await prisma.user.create({ data: { id: 'user-1', email: 'a@b.com', passwordHash: 'h', name: 'A' } });
      return { refreshTokens: new PrismaRefreshTokenStore(prisma as never) };
    },
    { contracts: ['refreshTokens'], concurrent: true },
  );

  it.each(cases.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    await c.run();
  });
});
