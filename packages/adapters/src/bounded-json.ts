import { parseObservedShape } from '../../core/src/json-shape.ts';

/** For control/evidence documents, accept exact integer tokens only. Decimal operands remain strings. */
export function parseBoundedControlJson(input: string, maxBytes: number): unknown {
  if (Buffer.byteLength(input, 'utf8') > maxBytes || !parseObservedShape(input, true, false).ok) throw new Error('INVALID_CONTROL_JSON');
  for (const [token] of input.matchAll(/"(?:[^"\\]|\\[\s\S])*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/gu)) {
    if (!token.startsWith('"') && (!Number.isSafeInteger(Number(token)) || String(Number(token)) !== token)) throw new Error('INVALID_CONTROL_JSON');
  }
  return JSON.parse(input);
}
