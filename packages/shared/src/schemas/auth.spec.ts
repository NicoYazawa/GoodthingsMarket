import { describe, expect, it } from 'vitest';
import { loginSchema, registerSchema, userSchema } from './auth.js';

describe('registerSchema', () => {
  it('接受合法输入并去掉多余字段', () => {
    const parsed = registerSchema.parse({
      email: 'a@b.com',
      password: 'longenough1',
      name: 'Alice',
      extra: 'x',
    });
    expect(parsed).toEqual({ email: 'a@b.com', password: 'longenough1', name: 'Alice' });
  });

  it.each([
    [{ email: 'bad', password: 'longenough1', name: 'A' }],
    [{ email: 'a@b.com', password: 'short', name: 'A' }],
    [{ email: 'a@b.com', password: 'longenough1', name: '' }],
  ])('拒绝非法输入 %#', (input) => {
    expect(() => registerSchema.parse(input)).toThrow();
  });
});

describe('loginSchema', () => {
  it('接受 email+password', () => {
    expect(loginSchema.parse({ email: 'a@b.com', password: 'x' })).toEqual({
      email: 'a@b.com',
      password: 'x',
    });
  });
});

describe('userSchema', () => {
  it('接受 UserPublic 形状', () => {
    expect(() =>
      userSchema.parse({
        id: 'c1',
        email: 'a@b.com',
        name: 'A',
        role: 'CUSTOMER',
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    ).not.toThrow();
  });
});
