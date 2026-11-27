import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { requireJwtSecret } from '../src/config/jwt-secret.js';

const original = process.env.JWT_SECRET;

beforeEach(() => {
  delete process.env.JWT_SECRET;
});

afterEach(() => {
  if (original === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = original;
});

describe('requireJwtSecret', () => {
  it('缺少密钥时拒绝启动', () => {
    expect(() => requireJwtSecret()).toThrow(/at least 32 chars/);
  });

  it('示例占位值拒绝启动', () => {
    process.env.JWT_SECRET = 'change-me-min-32-bytes-secret-value-000000';
    expect(() => requireJwtSecret()).toThrow(/not a placeholder/);
  });

  it('短密钥拒绝启动', () => {
    process.env.JWT_SECRET = 'too-short';
    expect(() => requireJwtSecret()).toThrow(/at least 32 chars/);
  });

  it('足够长的随机密钥可正常使用', () => {
    process.env.JWT_SECRET = 'a'.repeat(48);
    expect(requireJwtSecret()).toBe('a'.repeat(48));
  });
});
