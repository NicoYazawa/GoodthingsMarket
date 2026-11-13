import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AdminGuard } from '../src/common/admin.guard.js';
import { ErrorCodes } from '@gm/shared';

function ctxWith(user: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('AdminGuard', () => {
  const guard = new AdminGuard();

  it('ADMIN 放行', () => {
    expect(guard.canActivate(ctxWith({ id: 'u1', role: 'ADMIN' }))).toBe(true);
  });

  it('CUSTOMER → 403 AUTH_FORBIDDEN', () => {
    try {
      guard.canActivate(ctxWith({ id: 'u2', role: 'CUSTOMER' }));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ForbiddenException);
      expect((e as ForbiddenException).getResponse()).toMatchObject({ code: ErrorCodes.AUTH_FORBIDDEN });
    }
  });

  it('未认证（user 缺失/为 null）→ 403 AUTH_FORBIDDEN', () => {
    expect(() => guard.canActivate(ctxWith(undefined))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(ctxWith(null))).toThrow(ForbiddenException);
  });
});
