import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveSeedCredentials } from '../src/config/seed-credentials.js';

const KEYS = [
  'SEED_ADMIN_EMAIL',
  'SEED_ADMIN_PASSWORD',
  'SEED_DEMO_EMAIL',
  'SEED_DEMO_PASSWORD',
  'NODE_ENV',
] as const;

const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

beforeEach(() => {
  for (const key of KEYS) delete process.env[key];
  process.env.NODE_ENV = 'test';
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const key of KEYS) {
    const value = original[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('resolveSeedCredentials', () => {
  it('开发态未配置口令时生成一次性随机口令', () => {
    const first = resolveSeedCredentials();
    const second = resolveSeedCredentials();
    expect(first.map((item) => item.role)).toEqual(['ADMIN', 'CUSTOMER']);
    expect(first[0]!.password.length).toBeGreaterThanOrEqual(20);
    expect(first[0]!.password).not.toBe(second[0]!.password);
    expect(vi.mocked(console.log)).toHaveBeenCalled();
  });

  it('使用环境变量配置的口令与邮箱', () => {
    process.env.SEED_ADMIN_EMAIL = 'ops@example.com';
    process.env.SEED_ADMIN_PASSWORD = 'configured-strong-password';
    process.env.SEED_DEMO_PASSWORD = 'configured-demo-password';
    const credentials = resolveSeedCredentials();
    expect(credentials[0]!.email).toBe('ops@example.com');
    expect(credentials[0]!.password).toBe('configured-strong-password');
    expect(credentials[1]!.password).toBe('configured-demo-password');
  });

  it('生产环境缺少口令时拒绝启动', () => {
    process.env.NODE_ENV = 'production';
    expect(() => resolveSeedCredentials()).toThrow(/Missing env SEED_ADMIN_PASSWORD/);
  });

  it('生产环境口令过短时拒绝启动', () => {
    process.env.NODE_ENV = 'production';
    process.env.SEED_ADMIN_PASSWORD = 'short';
    expect(() => resolveSeedCredentials()).toThrow(/at least 12 chars/);
  });
});
