/** Restricted scalar serialization: no escaping, URL normalization or credential injection. */
export type ScalarType = 'string' | 'integer' | 'boolean';
export type BindingLocation = 'path' | 'query';
export type RequestBinding = Readonly<{ in: BindingLocation; name: string; value: string }>;
export const MAX_BINDINGS = 12;

export function safeBindingName(name: unknown): name is string {
  return typeof name === 'string' && /^[A-Za-z][A-Za-z0-9_.~-]{0,63}$/u.test(name) &&
    !/[\r\n]/u.test(name) && !/(?:token|password|secret|credential|authorization|api[_.-]?key|session|cookie|signature)/iu.test(name);
}

export function validBindingValue(type: ScalarType, value: unknown): value is string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,127}$/u.test(value) || /[\r\n]/u.test(value)) return false;
  if (type === 'boolean') return value === 'true' || value === 'false';
  if (type === 'integer') return /^(?:0|-?[1-9]\d*)$/u.test(value) && Number.isSafeInteger(Number(value));
  return type === 'string';
}

export function isLiteralRequestPath(path: string): boolean {
  return path.length <= 2048 && /^\/[A-Za-z0-9._~\/-]*$/u.test(path) &&
    !path.includes('//') && !path.split('/').some((part) => part === '.' || part === '..') &&
    !/[\r\n]/u.test(path);
}

export function normalizeBindings(raw: unknown): readonly RequestBinding[] | undefined {
  if (!Array.isArray(raw) || raw.length > MAX_BINDINGS) return undefined;
  const seen = new Set<string>();
  const result: RequestBinding[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).length !== 3 ||
        !Object.hasOwn(item, 'in') || !Object.hasOwn(item, 'name') || !Object.hasOwn(item, 'value') ||
        (item.in !== 'path' && item.in !== 'query') || !safeBindingName(item.name) || !validBindingValue('string', item.value)) return undefined;
    const key = item.in + ':' + item.name;
    if (seen.has(key)) return undefined;
    seen.add(key);
    result.push(Object.freeze({ in: item.in, name: item.name, value: item.value }));
  }
  return Object.freeze(result.sort((a, b) => {
    const left = a.in + ':' + a.name, right = b.in + ':' + b.name;
    return left < right ? -1 : left > right ? 1 : 0;
  }));
}

/** Whole-segment path templates and form-style scalar query values only. */
export function serializeBoundTarget(template: string, raw: unknown): string | undefined {
  const bindings = normalizeBindings(raw);
  if (!bindings || !template.startsWith('/') || template.length > 2048) return undefined;
  const path = new Map(bindings.filter((item) => item.in === 'path').map((item) => [item.name, item.value]));
  const used = new Set<string>();
  const segments: string[] = [];
  for (const segment of template.split('/')) {
    if (segment.startsWith('{') && segment.endsWith('}')) {
      const name = segment.slice(1, -1);
      const value = path.get(name);
      if (!safeBindingName(name) || value === undefined) return undefined;
      used.add(name);
      segments.push(value);
    } else segments.push(segment);
  }
  const pathname = segments.join('/');
  if (used.size !== path.size || !isLiteralRequestPath(pathname)) return undefined;
  const query = bindings.filter((item) => item.in === 'query').map((item) => item.name + '=' + item.value).join('&');
  const target = pathname + (query ? '?' + query : '');
  return target.length <= 2048 ? target : undefined;
}

/** The transport independently reconstructs the exact target from the plan identity. */
export function matchesBoundTarget(operationId: string, method: string, raw: unknown, target: string): boolean {
  try {
    const id: unknown = JSON.parse(operationId);
    if (!Array.isArray(id) || id.length !== 4 || id[0] !== 'openapi' ||
        id[2] !== method || typeof id[3] !== 'string') return false;
    const normalized = normalizeBindings(raw);
    if (!normalized || JSON.stringify(normalized) !== JSON.stringify(raw)) return false;
    return serializeBoundTarget(id[3], normalized) === target;
  } catch { return false; }
}

/** The literal subset also binds the target to the operation identity. */
export function matchesLiteralTarget(operationId: string, method: string, target: string): boolean {
  try {
    const id: unknown = JSON.parse(operationId);
    return Array.isArray(id) && id.length === 4 && (id[0] === 'openapi' || id[0] === 'manual') &&
      id[2] === method && id[3] === target && isLiteralRequestPath(target);
  } catch { return false; }
}
