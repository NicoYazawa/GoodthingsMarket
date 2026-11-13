import { afterAll, describe, expect, it } from 'vitest';
import { createTestPrisma } from './db.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

describe('pg_trgm search index', () => {
  const prisma: PrismaClient = createTestPrisma();
  afterAll(() => prisma.$disconnect());

  it('trgm 索引存在于 Product 名称表达式上', async () => {
    const rows = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes WHERE tablename = 'Product'`;
    const names = rows.map((r) => r.indexname);
    expect(names).toContain('product_name_zh_trgm_idx');
    expect(names).toContain('product_name_en_trgm_idx');
  });

  it('扩展已安装且 ILIKE 查询可执行', async () => {
    const rows = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT name FROM pg_available_extensions WHERE name = 'pg_trgm'`;
    expect(rows.length).toBe(1);
    await prisma.$queryRaw`SELECT id FROM "Product" WHERE ("nameI18n"->>'zh') ILIKE ${'%香%'}`;
  });
});
