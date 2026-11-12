import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('prisma data layer', () => {
  let prisma: PrismaClient;
  beforeAll(() => { prisma = createTestPrisma(); });
  beforeEach(() => resetDb(prisma));
  afterAll(() => prisma.$disconnect());

  it('User 唯一邮箱约束生效', async () => {
    await prisma.user.create({ data: { email: 'a@b.com', passwordHash: 'h', name: 'A' } });
    await expect(
      prisma.user.create({ data: { email: 'a@b.com', passwordHash: 'h', name: 'B' } }),
    ).rejects.toThrow();
  });

  it('RefreshToken/RevokedTokenFamily 可写可读', async () => {
    await prisma.user.create({ data: { id: 'u1', email: 'c@d.com', passwordHash: 'h', name: 'C' } });
    await prisma.refreshToken.create({
      data: { id: 'tok1', familyId: 'f1', userId: 'u1', createdAt: new Date(), expiresAt: new Date(Date.now() + 1000), familyExpiresAt: new Date(Date.now() + 2000) },
    });
    await prisma.revokedTokenFamily.create({ data: { familyId: 'f0', revokedAt: new Date() } });
    expect(await prisma.refreshToken.findUnique({ where: { id: 'tok1' } })).not.toBeNull();
    expect(await prisma.revokedTokenFamily.findUnique({ where: { familyId: 'f0' } })).not.toBeNull();
  });
});
