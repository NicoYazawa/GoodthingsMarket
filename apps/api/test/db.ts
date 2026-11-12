import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

export function createTestPrisma(): PrismaClient {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString:
        process.env.TEST_DATABASE_URL ?? 'postgresql://gm:gm@localhost:5432/goodthings_test',
    }),
  });
}

const TABLES = [
  'User', 'Address', 'Category', 'Product', 'ProductImage', 'ProductSku', 'Cart', 'CartItem',
  'Order', 'OrderItem', 'OrderStatusHistory', 'Payment', 'AnalyticsEvent', 'RefreshToken', 'RevokedTokenFamily',
];

export async function resetDb(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(',')} CASCADE`);
}
