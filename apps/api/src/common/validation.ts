import { BadRequestException } from '@nestjs/common';
import { ErrorCodes, type ErrorEnvelope } from '@gm/shared';

export function validationExceptionFactory(issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) {
  const details = issues.map((i) => ({ path: i.path.map(String), message: i.message }));
  const body: ErrorEnvelope = {
    code: ErrorCodes.VALIDATION_FAILED,
    message: details.map((d) => `${d.path.join('.') || '(root)'}: ${d.message}`).join('; '),
    details,
  };
  return new BadRequestException(body);
}
