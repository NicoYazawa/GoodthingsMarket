import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { ErrorCodes, type ErrorEnvelope } from '@gm/shared';

@Catch()
export class ErrorEnvelopeFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorEnvelopeFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();
      const body: ErrorEnvelope =
        typeof raw === 'object' && raw !== null && 'code' in raw
          ? (raw as ErrorEnvelope)
          : { code: codeForStatus(status), message: exception.message };
      res.status(status).json(body);
      return;
    }
    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: ErrorCodes.INTERNAL_ERROR,
      message: 'Internal server error',
    } satisfies ErrorEnvelope);
  }
}

export function codeForStatus(status: number): string {
  if (status === 401) return ErrorCodes.AUTH_UNAUTHENTICATED;
  if (status === 403) return ErrorCodes.AUTH_FORBIDDEN;
  if (status === 404) return ErrorCodes.NOT_FOUND;
  if (status === 405) return ErrorCodes.METHOD_NOT_ALLOWED;
  if (status >= 400 && status < 500) return ErrorCodes.REQUEST_FAILED;
  return ErrorCodes.INTERNAL_ERROR;
}
