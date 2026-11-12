process.env.JWT_SECRET ??= 'test-secret-at-least-32-bytes-long-0000';
process.env.JWT_ISSUER ??= 'goodthings-market';
process.env.JWT_AUDIENCE ??= 'web';
process.env.DATABASE_URL ??= process.env.TEST_DATABASE_URL ?? 'postgresql://gm:gm@localhost:5432/goodthings_test';
