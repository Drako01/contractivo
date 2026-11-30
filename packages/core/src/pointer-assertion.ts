import type { Verdict } from './contracts.ts';
import { parseObservedShape } from './json-shape.ts';
import type { JsonShape } from './json-shape.ts';

export const pointerOperators = ['exists', 'absent', 'null', 'string', 'number', 'integer', 'boolean', 'object', 'array'] as const;
export type PointerOperator = (typeof pointerOperators)[number];
export type PointerExpectation = Readonly<{ pointer: string; operator: PointerOperator }>;
export type PointerAssertion = Readonly<{
  verdict: Verdict;
  reason: 'matched' | 'mismatch' | 'notObserved' | 'noExpectation' | 'unsupported' | 'invalidJson' | 'ambiguousJson' | 'observationLimit';
}>;

/** RFC 6901 string representation only; no URI fragments or prototype access. */
export function pointerTokens(value: unknown): readonly string[] | undefined {
  if (typeof value !== 'string' || value.length > 512 || /[\u0000-\u001f\u007f]/u.test(value)) return undefined;
  if (value === '') return Object.freeze([]);
  if (!value.startsWith('/')) return undefined;
  const tokens = value.slice(1).split('/');
  if (tokens.length > 32 || tokens.some((token) => /~(?:[^01]|$)/u.test(token))) return undefined;
  const decoded = tokens.map((token) => token.replace(/~1/gu, '/').replace(/~0/gu, '~'));
  if (decoded.some((token) => ['__proto__', 'constructor', 'prototype'].includes(token))) return undefined;
  return Object.freeze(decoded);
}

export function isPointerExpectation(value: unknown): value is PointerExpectation | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return Object.keys(candidate).length === 2 && Object.hasOwn(candidate, 'pointer') && Object.hasOwn(candidate, 'operator') &&
    pointerTokens(candidate.pointer) !== undefined && typeof candidate.operator === 'string' &&
    (pointerOperators as readonly string[]).includes(candidate.operator);
}

function locate(root: JsonShape, tokens: readonly string[]): JsonShape | undefined | false {
  let current = root;
  for (const token of tokens) {
    let next: JsonShape | undefined;
    if (current.kind === 'object') next = current.properties.get(token);
    else if (current.kind === 'array') {
      // An invalid array token is not evidence that a valid path is absent.
      if (!/^(0|[1-9]\d*)$/u.test(token)) return false;
      const index = Number(token);
      if (!Number.isSafeInteger(index)) return false;
      next = current.items[index];
    } else return undefined;
    if (!next) return undefined;
    current = next;
  }
  return current;
}

/** Only verdict and reason escape the transient observation. */
export function assertPointer(expectation: PointerExpectation | undefined, json?: string): PointerAssertion {
  const result = (verdict: Verdict, reason: PointerAssertion['reason']): PointerAssertion => Object.freeze({ verdict, reason });
  if (!isPointerExpectation(expectation)) return result('UNSUPPORTED', 'unsupported');
  if (!expectation) return result('SKIP', 'noExpectation');
  if (json === undefined || !json.length) return result('INCONCLUSIVE', 'notObserved');
  const parsed = parseObservedShape(json);
  if (!parsed.ok) return result(parsed.reason === 'invalidJson' ? 'FAIL' : 'INCONCLUSIVE', parsed.reason);
  const found = locate(parsed.shape, pointerTokens(expectation.pointer)!);
  if (found === false) return result('UNSUPPORTED', 'unsupported');
  const op = expectation.operator;
  const matched = op === 'absent' ? found === undefined : op === 'exists' ? found !== undefined :
    found !== undefined && (op === found.kind || (op === 'integer' && found.kind === 'number' && found.integer));
  return matched ? result('PASS', 'matched') : result('FAIL', 'mismatch');
}
