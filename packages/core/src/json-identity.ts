import { parseObservedShape } from './json-shape.ts';
import type { JsonShape } from './json-shape.ts';

/** Canonical typed identity, with exact decimals and sorted object keys. */
export function scalarIdentity(shape: JsonShape): string | undefined {
  switch (shape.kind) {
    case 'null': return 'n';
    case 'boolean': return shape.value === undefined ? undefined : shape.value ? 't' : 'f';
    case 'string': return shape.value === undefined ? undefined : 's' + JSON.stringify(shape.value);
    case 'number': {
      if (!shape.decimal) return undefined;
      const { coefficient, exponent } = shape.decimal;
      if (coefficient === 0n) return 'd0';
      const digits = coefficient.toString();
      const normalized = digits.replace(/0+$/u, '');
      return 'd' + normalized + 'e' + (exponent + digits.length - normalized.length);
    }
    default: return undefined;
  }
}

/** Caller supplies the shared evaluation budget; no observed identity is retained in results. */
export function shapeIdentity(shape: JsonShape, spend: () => boolean): string | undefined {
  if (!spend()) return undefined;
  if (shape.kind === 'array') {
    const items: string[] = [];
    for (const child of shape.items) {
      const key = shapeIdentity(child, spend);
      if (key === undefined) return undefined;
      items.push(key);
    }
    return '[' + items.join(',') + ']';
  }
  if (shape.kind === 'object') {
    const items: string[] = [];
    for (const name of [...shape.properties.keys()].sort()) {
      const key = shapeIdentity(shape.properties.get(name)!, spend);
      if (key === undefined) return undefined;
      items.push(JSON.stringify(name) + ':' + key);
    }
    return '{' + items.join(',') + '}';
  }
  return scalarIdentity(shape);
}

/** Contract values originate in a bounded parsed document. Numeric source must be exact.
 * Reject non-JSON shapes, cycles, accessors, excessive values and rounded numeric literals.
 */
export function compileLiteralIdentity(value: unknown, exactIntegerSource: boolean): string | undefined {
  let nodes = 0;
  let chars = 0;
  const copy = (item: unknown, depth: number): JsonShape | undefined => {
    if (++nodes > 256 || depth > 16) return undefined;
    if (item === null) return { kind: 'null' };
    if (typeof item === 'boolean') return { kind: 'boolean', value: item };
    if (typeof item === 'string') {
      chars += item.length;
      return item.length <= 1024 && chars <= 8192 ? { kind: 'string', value: item, length: [...item].length } : undefined;
    }
    if (typeof item === 'number') {
      if (!exactIntegerSource || !Number.isSafeInteger(item)) return undefined;
      const parsed = parseObservedShape(String(item), true, true);
      return parsed.ok ? parsed.shape : undefined;
    }
    if (!item || typeof item !== 'object') return undefined;
    if (Array.isArray(item)) {
      if (item.length > 64 || Object.keys(item).length !== item.length) return undefined;
      const items: JsonShape[] = [];
      for (let index = 0; index < item.length; index++) {
        const desc = Object.getOwnPropertyDescriptor(item, String(index));
        if (!desc || !Object.hasOwn(desc, 'value')) return undefined;
        const child = copy(desc.value, depth + 1);
        if (!child) return undefined;
        items.push(child);
      }
      return { kind: 'array', items };
    }
    if (Object.getPrototypeOf(item) !== Object.prototype && Object.getPrototypeOf(item) !== null) return undefined;
    const keys = Object.keys(item);
    if (keys.length > 64) return undefined;
    const properties = new Map<string, JsonShape>();
    for (const name of keys) {
      chars += name.length;
      if (name.length > 256 || chars > 8192) return undefined;
      const desc = Object.getOwnPropertyDescriptor(item, name);
      if (!desc || !Object.hasOwn(desc, 'value')) return undefined;
      const child = copy(desc.value, depth + 1);
      if (!child) return undefined;
      properties.set(name, child);
    }
    return { kind: 'object', properties };
  };
  const shape = copy(value, 0);
  if (!shape) return undefined;
  const identity = shapeIdentity(shape, () => true);
  return identity !== undefined && identity.length <= 8192 ? identity : undefined;
}
