export const HTTP_METHODS = [
  'GET', 'PUT', 'POST', 'DELETE', 'OPTIONS', 'HEAD', 'PATCH', 'TRACE',
] as const;

export type HttpMethod = (typeof HTTP_METHODS)[number];
export type Verdict =
  | 'PASS'
  | 'FAIL'
  | 'INCONCLUSIVE'
  | 'BLOCKED'
  | 'SKIP'
  | 'CANCELLED'
  | 'UNSUPPORTED';

export type ContractSource = Readonly<{
  kind: 'openapi' | 'manual';
  path: string;
  sha256: string;
}>;

export type OperationRef = Readonly<{
  id: string;
  method: HttpMethod;
  path: string;
  source: ContractSource;
}>;

export function operationRef(
  method: HttpMethod,
  path: string,
  source: ContractSource,
): OperationRef {
  if (!HTTP_METHODS.includes(method)) throw new Error('INVALID_METHOD');
  if (!path.startsWith('/') || path.startsWith('//') || /[?#\\\u0000-\u0020]/u.test(path)) {
    throw new Error('INVALID_OPERATION_PATH');
  }
  if (
    !source.path ||
    source.path.startsWith('/') ||
    /[:\\\u0000-\u001f]/u.test(source.path) ||
    source.path.split('/').some((segment) => !segment || segment === '.' || segment === '..') ||
    !/^[a-f0-9]{64}$/u.test(source.sha256) ||
    !['manual', 'openapi'].includes(source.kind)
  ) {
    throw new Error('INVALID_SOURCE');
  }
  return Object.freeze({
    id: JSON.stringify([source.kind, source.path, method, path]),
    method,
    path,
    source: Object.freeze({ ...source }),
  });
}
