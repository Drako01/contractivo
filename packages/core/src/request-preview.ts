import type { PointerExpectation } from './pointer-assertion.ts';
import type { OperationRef } from './contracts.ts';
import { localEnvironment } from './environment.ts';
import type { LocalEnvironment } from './environment.ts';

export type BodyExpectation = 'present' | 'absent';

export function isBodyExpectation(value: unknown): value is BodyExpectation | undefined {
  return value === undefined || value === 'present' || value === 'absent';
}

export type RequestPreview = Readonly<{
  operationId: string;
  contractSha256: string;
  method: 'GET' | 'HEAD';
  url: string;
  requestCount: 1;
  requestTimeoutMs: number;
  maxResponseBytes: number;
  bodyExpectation?: BodyExpectation;
  pointerExpectation?: PointerExpectation;
}>;

/** A bounded literal request target, not an executable or authorized plan. */
export function staticRequestPreview(operation: OperationRef, environment: LocalEnvironment): RequestPreview {
  const target = localEnvironment(environment.baseUrl);
  if (operation.method !== 'GET' && operation.method !== 'HEAD') throw new Error('UNSUPPORTED_PREVIEW_METHOD');
  const path = operation.path;
  if (!isLiteralRequestPath(path)) throw new Error('UNSUPPORTED_PREVIEW_PATH');
  return Object.freeze({
    operationId: operation.id,
    contractSha256: operation.source.sha256,
    method: operation.method,
    url: target.baseUrl + path,
    requestCount: 1,
    requestTimeoutMs: target.requestTimeoutMs,
    maxResponseBytes: target.maxResponseBytes,
  });
}

export function isLiteralRequestPath(path: string): boolean {
  return path.length <= 2048 && /^\/[A-Za-z0-9._~\/-]*$/u.test(path) &&
    !path.includes('//') && !path.split('/').some((part) => part === '.' || part === '..') &&
    !/[\r\n]/u.test(path);
}
