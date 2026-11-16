// 变异测试专用环境：Stryker sandbox 内相对路径找不到根 .env，显式固定测试库（本机 5433）
process.env.TEST_DATABASE_URL ??= 'postgresql://gm:gm@localhost:5433/goodthings_test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long-0000';
process.env.JWT_ISSUER ??= 'goodthings-market';
process.env.JWT_AUDIENCE ??= 'web';