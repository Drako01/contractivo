/** Restricted scalar/array serialization: only generated delimiters, no credential injection. */
export type ScalarType = 'string' | 'integer' | 'boolean' | 'number';
export type ArraySerialization = 'csv' | 'repeat' | 'space' | 'pipe';
export type BindingLocation = 'path' | 'query';
export type RequestBinding = Readonly<{ in: BindingLocation; name: string; value: string; serialization?: ArraySerialization }>;
export const MAX_BINDINGS = 12;
export const MAX_ARRAY_ITEMS = 16;

export function safeBindingName(name: unknown): name is string {
  return typeof name === 'string' && /^[A-Za-z][A-Za-z0-9_.~-]{0,63}$/u.test(name) &&
    !/[\r\n]/u.test(name) && !/(?:token|password|secret|credential|authorization|api[_.-]?key|session|cookie|signature)/iu.test(name);
}

export function validBindingValue(type: ScalarType, value: unknown): value is string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,127}$/u.test(value) || /[\r\n]/u.test(value)) return false;
  if (type === 'boolean') return value === 'true' || value === 'false';
  if (type === 'integer') return /^(?:0|-?[1-9]\d*)$/u.test(value) && Number.isSafeInteger(Number(value));
  // Bounded exact decimal lexemes; never coerce to binary floating point.
  if (type === 'number') return /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(value);
  return type === 'string';
}

/** Comma-separated native input; item values never contain delimiters. */
export function arrayBindingValues(type: ScalarType, value: unknown): readonly string[] | undefined {
  if (typeof value !== 'string' || value.length > 2048) return undefined;
  const items = value.split(',');
  if (!items.length || items.length > MAX_ARRAY_ITEMS || !items.every((item) => validBindingValue(type, item))) return undefined;
  return Object.freeze(items);
}

export function isArraySerialization(value: unknown): value is ArraySerialization {
  return value === 'csv' || value === 'repeat' || value === 'space' || value === 'pipe';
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
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        !Object.hasOwn(item, 'in') || !Object.hasOwn(item, 'name') || !Object.hasOwn(item, 'value') ||
        (item.in !== 'path' && item.in !== 'query') || !safeBindingName(item.name)) return undefined;
    const array = Object.hasOwn(item, 'serialization');
    if (Object.keys(item).length !== (array ? 4 : 3)) return undefined;
    if (array) {
      if (!isArraySerialization(item.serialization) || (item.in === 'path' && item.serialization !== 'csv') ||
          !arrayBindingValues('string', item.value)) return undefined;
    } else if (!validBindingValue('string', item.value)) return undefined;
    const key = item.in + ':' + item.name;
    if (seen.has(key)) return undefined;
    seen.add(key);
    result.push(Object.freeze({ in: item.in, name: item.name, value: item.value,
      ...(array ? { serialization: item.serialization as ArraySerialization } : {}) }));
  }
  return Object.freeze(result.sort((a, b) => {
    const left = a.in + ':' + a.name, right = b.in + ':' + b.name;
    return left < right ? -1 : left > right ? 1 : 0;
  }));
}

/** Whole-segment simple path and bounded query serialization. Only the serializer creates delimiters. */
export function serializeBoundTarget(template: string, raw: unknown): string | undefined {
  const bindings = normalizeBindings(raw);
  if (!bindings || !template.startsWith('/') || template.length > 2048 || template.includes('//')) return undefined;
  const path = new Map(bindings.filter((item) => item.in === 'path').map((item) => [item.name, item]));
  const used = new Set<string>();
  const segments: string[] = [];
  for (const segment of template.split('/')) {
    if (segment.startsWith('{') && segment.endsWith('}')) {
      const name = segment.slice(1, -1);
      const binding = path.get(name);
      if (!safeBindingName(name) || binding === undefined) return undefined;
      used.add(name);
      segments.push(binding.value);
    } else {
      // Literal segments cannot acquire commas, escapes, or path traversal via the source.
      if (!isLiteralRequestPath('/' + segment)) return undefined;
      segments.push(segment);
    }
  }
  const pathname = segments.join('/');
  if (used.size !== path.size || !pathname.startsWith('/') || pathname.includes('//')) return undefined;
  const pairs: string[] = [];
  for (const item of bindings) {
    if (item.in !== 'query') continue;
    const values = item.serialization === undefined ? [item.value] : item.value.split(',');
    if (item.serialization === 'repeat') {
      for (const value of values) pairs.push(item.name + '=' + value);
    } else {
      const delimiter = item.serialization === 'space' ? '%20' : item.serialization === 'pipe' ? '%7C' : ',';
      pairs.push(item.name + '=' + values.join(delimiter));
    }
  }
  const target = pathname + (pairs.length ? '?' + pairs.join('&') : '');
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
