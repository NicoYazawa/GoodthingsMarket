import { BadRequestException, StandardSchemaValidationPipe } from '@nestjs/common';
import { ErrorCodes, type ErrorEnvelope } from '@gm/shared';

// 参数签名直接从管道的 exceptionFactory 类型推导，避免手写 Issue 形状与包内类型漂移
type PipeOptions = ConstructorParameters<typeof StandardSchemaValidationPipe>[0];
type ExceptionFactory = NonNullable<NonNullable<PipeOptions>['exceptionFactory']>;
type Issues = Parameters<ExceptionFactory>[0];

export function validationExceptionFactory(issues: Issues) {
  const list = issues as ReadonlyArray<{ message?: string; path?: readonly PropertyKey[] }>;
  const details = list.map((i) => ({ path: (i.path ?? []).map(String), message: i.message ?? '' }));
  const body: ErrorEnvelope = {
    code: ErrorCodes.VALIDATION_FAILED,
    message: details.map((d) => `${d.path.join('.') || '(root)'}: ${d.message}`).join('; '),
    details,
  };
  return new BadRequestException(body);
}
