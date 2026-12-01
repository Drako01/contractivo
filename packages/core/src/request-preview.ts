import type { TestIdentity } from './test-identity.ts';
import { isPointerExpectation } from './pointer-assertion.ts';
import type { HeaderExpectation } from './manual-header-assertion.ts';
import type { PointerExpectation } from './pointer-assertion.ts';
import type { OperationRef } from './contracts.ts';
import { isLiteralRequestPath } from './request-bindings.ts';
import type { RequestBinding } from './request-bindings.ts';
export { isLiteralRequestPath } from './request-bindings.ts';
import { localEnvironment } from './environment.ts';
import type { LocalEnvironment } from './environment.ts';

export type BodyExpectation = 'present' | 'absent';

export function isBodyExpectation(value: unknown): value is BodyExpectation | undefined {
  return value === undefined || value === 'present' || value === 'absent';
}

export type DisposableMutationMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type RequestMethod = 'GET' | 'HEAD' | DisposableMutationMethod;

/** Mutations are never enabled by the environment alone. */
export function isDisposableMutation(method: unknown): method is DisposableMutationMethod {
  return method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
}

export type RequestPreview = Readonly<{
  operationId: string;
  contractSha256: string;
  method: RequestMethod;
  url: string;
  requestCount: 1;
  requestTimeoutMs: number;
  maxResponseBytes: number;
  bodyExpectation?: BodyExpectation;
  statusExpectation?: string;
  headerExpectations?: readonly HeaderExpectation[];
  pointerExpectation?: PointerExpectation;
  pointerExpectations?: readonly PointerExpectation[];
  bindings?: readonly RequestBinding[];
  jsonBody?: string;
  identity?: TestIdentity;
  negative?: true;
}>;

export const MAX_POINTER_EXPECTATIONS = 4;

/** Legacy single expectation and ordered list are mutually exclusive. */
export function validRequestPointerExpectations(request: RequestPreview): boolean {
  if (!isPointerExpectation(request.pointerExpectation)) return false;
  const list = request.pointerExpectations;
  if (list === undefined) return true;
  if (request.pointerExpectation !== undefined || !Array.isArray(list) || list.length < 1 || list.length > MAX_POINTER_EXPECTATIONS) return false;
  const keys = new Set<string>();
  for (const entry of list) {
    const item: unknown = entry;
    if (!isPointerExpectation(item) || item === undefined) return false;
    const key = JSON.stringify([item.pointer, item.operator, item.operand ?? null]);
    if (keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}

export function requestPointerExpectations(request: RequestPreview): readonly PointerExpectation[] {
  return request.pointerExpectations ?? (request.pointerExpectation ? [request.pointerExpectation] : []);
}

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

