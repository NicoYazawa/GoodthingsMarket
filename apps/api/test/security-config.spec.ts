import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveCorsOrigins } from '../src/config/cors.js';
import { isCookieSecure } from '../src/auth/cookies.js';

const KEYS = ['CORS_ORIGINS', 'COOKIE_SECURE', 'NODE_ENV'] as const;
const original = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));

beforeEach(() => {
  for (const key of KEYS) delete process.env[key];
  process.env.NODE_ENV = 'test';
});

afterEach(() => {
  for (const key of KEYS) {
    const value = original[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('resolveCorsOrigins', () => {
  it('开发态未配置时回落到 localhost:5173', () => {
    expect(resolveCorsOrigins()).toEqual(['http://localhost:5173']);
  });

  it('解析逗号分隔的白名单', () => {
    process.env.CORS_ORIGINS = ' https://a.example.com , https://b.example.com ';
    expect(resolveCorsOrigins()).toEqual(['https://a.example.com', 'https://b.example.com']);
  });

  it('拒绝通配符', () => {
    process.env.CORS_ORIGINS = '*';
    expect(() => resolveCorsOrigins()).toThrow(/cannot contain \*/);
  });

  it('生产环境必须显式配置', () => {
    process.env.NODE_ENV = 'production';
    expect(() => resolveCorsOrigins()).toThrow(/must be set in production/);
  });
});

describe('isCookieSecure', () => {
  it('开发态默认关闭', () => {
    expect(isCookieSecure()).toBe(false);
  });

  it('可用 COOKIE_SECURE 显式开启', () => {
    process.env.COOKIE_SECURE = 'true';
    expect(isCookieSecure()).toBe(true);
  });

  it('生产环境强制开启', () => {
    process.env.NODE_ENV = 'production';
    process.env.COOKIE_SECURE = 'false';
    expect(isCookieSecure()).toBe(true);
  });
});
