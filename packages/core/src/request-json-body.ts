import { parseObservedShape } from './json-shape.ts';
import type { JsonShape } from './json-shape.ts';
import { safeObjectField } from './request-bindings.ts';

export const MAX_REQUEST_JSON_BYTES = 4096;
export const REQUEST_JSON_MEDIA = 'application/json';

/** Exact synthetic JSON text; no examples, interpolation, file reads or coercion. */
export function validSyntheticJsonBody(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw.length || raw.length > MAX_REQUEST_JSON_BYTES ||
      Buffer.byteLength(raw, 'utf8') > MAX_REQUEST_JSON_BYTES || raw.trim() !== raw ||
      /[\r\n\uD800-\uDFFF]/u.test(raw)) return false;
  const parsed = parseObservedShape(raw, true, true);
  if (!parsed.ok || parsed.shape.kind !== 'object') return false;
  let nodes = 0;
  function safe(shape: JsonShape, depth: number): boolean {
    if (++nodes > 128 || depth > 8) return false;
    if (shape.kind === 'object') return shape.properties.size <= 16 &&
      [...shape.properties].every(([key, child]) => safeObjectField(key) && safe(child, depth + 1));
    if (shape.kind === 'array') return shape.items.length <= 16 && shape.items.every((child) => safe(child, depth + 1));
    if (shape.kind === 'string') return shape.value !== undefined && shape.length <= 512 &&
      !/[\u0000-\u001f\u007f\uD800-\uDFFF]/u.test(shape.value);
    return true;
  }
  return safe(parsed.shape, 0);
}
