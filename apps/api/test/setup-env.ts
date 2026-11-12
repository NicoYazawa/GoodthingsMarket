import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long-0000';
process.env.JWT_ISSUER ??= 'goodthings-market';
process.env.JWT_AUDIENCE ??= 'web';
process.env.TEST_DATABASE_URL ??= 'postgresql://gm:gm@localhost:5432/goodthings_test';
// 测试进程绝不使用 dev 库：无条件指向测试库（根 .env 的 DATABASE_URL 是 dev 库）
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
