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
          : {
              code: status === HttpStatus.UNAUTHORIZED ? ErrorCodes.AUTH_UNAUTHENTICATED : ErrorCodes.VALIDATION_FAILED,
              message: exception.message,
            };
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
