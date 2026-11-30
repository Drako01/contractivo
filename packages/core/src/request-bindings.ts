/** Restricted scalar/array serialization: only generated delimiters, no credential injection. */
export type ScalarType = 'string' | 'integer' | 'boolean' | 'number';
export type ArraySerialization = 'csv' | 'repeat' | 'space' | 'pipe';
export type ObjectSerialization = 'object-csv' | 'object-pairs' | 'object-form' | 'object-deep';
export type BindingSerialization = ArraySerialization | ObjectSerialization;
export type ObjectField = Readonly<{ name: string; type: ScalarType; required: boolean }>;
export const MAX_OBJECT_FIELDS = 8;
export type BindingLocation = 'path' | 'query';
export type RequestBinding = Readonly<{ in: BindingLocation; name: string; value: string; serialization?: BindingSerialization }>;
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

export function isObjectSerialization(value: unknown): value is ObjectSerialization {
  return value === 'object-csv' || value === 'object-pairs' || value === 'object-form' || value === 'object-deep';
}

export function safeObjectField(name: unknown): name is string {
  return safeBindingName(name) && name !== 'constructor' && name !== 'prototype';
}

/** Bounded key:value pairs; no JSON coercion, duplicate keys, or user-generated URI delimiters. */
export function objectBindingEntries(raw: unknown): readonly (readonly [string, string])[] | undefined {
  if (typeof raw !== 'string' || !raw.length || raw.length > 2048) return undefined;
  const pairs = raw.split(',');
  if (pairs.length > MAX_OBJECT_FIELDS) return undefined;
  const entries = new Map<string, string>();
  for (const pair of pairs) {
    const parts = pair.split(':');
    if (parts.length !== 2 || !safeObjectField(parts[0]) ||
        !validBindingValue('string', parts[1]) || entries.has(parts[0])) return undefined;
    entries.set(parts[0], parts[1]);
  }
  return Object.freeze([...entries].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, value]) => Object.freeze([key, value] as const)));
}

export function validObjectBinding(fields: readonly ObjectField[], raw: unknown): boolean {
  const entries = objectBindingEntries(raw);
  if (!entries) return false;
  const values = new Map(entries);
  return entries.every(([name, value]) => {
    const field = fields.find((candidate) => candidate.name === name);
    return field !== undefined && validBindingValue(field.type, value);
  }) && fields.every((field) => !field.required || values.has(field.name));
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
    const structured = Object.hasOwn(item, 'serialization');
    if (Object.keys(item).length !== (structured ? 4 : 3)) return undefined;
    let value: string;
    if (isObjectSerialization(item.serialization)) {
      if (!structured || (item.in === 'path' && item.serialization !== 'object-csv' && item.serialization !== 'object-pairs') ||
          (item.in === 'query' && item.serialization === 'object-pairs')) return undefined;
      const entries = objectBindingEntries(item.value);
      if (!entries) return undefined;
      value = entries.map(([key, part]) => key + ':' + part).join(',');
    } else if (structured) {
      if (!isArraySerialization(item.serialization) || (item.in === 'path' && item.serialization !== 'csv') ||
          !arrayBindingValues('string', item.value)) return undefined;
      value = item.value;
    } else {
      if (!validBindingValue('string', item.value)) return undefined;
      value = item.value;
    }
    const key = item.in + ':' + item.name;
    if (seen.has(key)) return undefined;
    seen.add(key);
    result.push(Object.freeze({ in: item.in, name: item.name, value,
      ...(structured ? { serialization: item.serialization as BindingSerialization } : {}) }));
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
      const entries = isObjectSerialization(binding.serialization) ? objectBindingEntries(binding.value) : undefined;
      segments.push(entries ? entries.map(([key, value]) => key + (binding.serialization === 'object-pairs' ? '=' : ',') + value).join(',') : binding.value);
    } else {
      // Literal segments cannot acquire commas, escapes, or path traversal via the source.
      if (!isLiteralRequestPath('/' + segment)) return undefined;
      segments.push(segment);
    }
  }
  const pathname = segments.join('/');
  if (used.size !== path.size || !pathname.startsWith('/') || pathname.includes('//')) return undefined;
  const pairs: string[] = [];
  const owners = new Map<string, string>();
  const add = (name: string, value: string, owner: string): boolean => {
    const existing = owners.get(name);
    if (existing !== undefined && existing !== owner) return false;
    owners.set(name, owner);
    pairs.push(name + '=' + value);
    return true;
  };
  for (const item of bindings) {
    if (item.in !== 'query') continue;
    if (isObjectSerialization(item.serialization)) {
      const entries = objectBindingEntries(item.value);
      if (!entries) return undefined;
      if (item.serialization === 'object-csv') {
        if (!add(item.name, entries.flatMap(([key, value]) => [key, value]).join(','), item.name)) return undefined;
      } else {
        for (const [key, value] of entries) {
          const name = item.serialization === 'object-deep' ? item.name + '%5B' + key + '%5D' : key;
          if (!add(name, value, item.name)) return undefined;
        }
      }
      continue;
    }
    const values = item.serialization === undefined ? [item.value] : item.value.split(',');
    if (item.serialization === 'repeat') {
      for (const value of values) if (!add(item.name, value, item.name)) return undefined;
    } else {
      const delimiter = item.serialization === 'space' ? '%20' : item.serialization === 'pipe' ? '%7C' : ',';
      if (!add(item.name, values.join(delimiter), item.name)) return undefined;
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
