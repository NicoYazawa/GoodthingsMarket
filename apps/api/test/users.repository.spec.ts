import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { UsersRepository } from '../src/users/users.repository.js';
import { createTestPrisma, resetDb } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('UsersRepository', () => {
  const prisma: PrismaClient = createTestPrisma();
  const repo = new UsersRepository(prisma as never);
  beforeEach(() => resetDb(prisma));
  afterAll(() => prisma.$disconnect());

  it('create + findByEmail/findById', async () => {
    const u = await repo.create({ email: 'a@b.com', passwordHash: 'h', name: 'A' });
    expect((await repo.findByEmail('a@b.com'))?.id).toBe(u.id);
    expect((await repo.findById(u.id))?.email).toBe('a@b.com');
    expect(await repo.findByEmail('nope@b.com')).toBeNull();
  });

  it('setRole 切换角色', async () => {
    const u = await repo.create({ email: 'a@b.com', passwordHash: 'h', name: 'A' });
    await repo.setRole(u.id, 'ADMIN');
    expect((await repo.findById(u.id))?.role).toBe('ADMIN');
  });
});
