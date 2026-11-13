import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ErrorCodes } from '@gm/shared';

interface RequestUser {
  user?: { role?: string } | null;
}

@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestUser>();
    if (req.user?.role === 'ADMIN') return true;
    throw new ForbiddenException({ code: ErrorCodes.AUTH_FORBIDDEN, message: 'Admin only' });
  }
}
