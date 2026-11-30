import type { Verdict } from './contracts.ts';
import { parseObservedShape } from './json-shape.ts';
import type { JsonShape } from './json-shape.ts';
import { matchesNumeric, parseNumericLexeme } from './numeric-schema.ts';

export const pointerOperators = ['exists', 'absent', 'null', 'string', 'number', 'integer', 'boolean', 'object', 'array', 'equals', 'range', 'length', 'contains'] as const;
export type PointerOperator = (typeof pointerOperators)[number];
// Literal operands are canonical JSON text, never parsed floating-point numbers.
export type PointerExpectation = Readonly<{ pointer: string; operator: PointerOperator; operand?: string }>;
type Operand = Readonly<{ kind: 'literal'; value: JsonShape }> |
  Readonly<{ kind: 'bounds'; min: number; max: number }>;
type OperandOperator = 'equals' | 'range' | 'length' | 'contains';

export function needsPointerOperand(operator: PointerOperator): operator is OperandOperator {
  return operator === 'equals' || operator === 'range' || operator === 'length' || operator === 'contains';
}

function decimalEqual(a: NonNullable<ReturnType<typeof parseNumericLexeme>>, b: NonNullable<ReturnType<typeof parseNumericLexeme>>): boolean {
  const exponent = Math.min(a.exponent, b.exponent);
  return a.coefficient * 10n ** BigInt(a.exponent - exponent) === b.coefficient * 10n ** BigInt(b.exponent - exponent);
}

function parseOperand(operator: OperandOperator, operand: unknown): Operand | undefined {
  if (typeof operand !== 'string' || operand.length > 1024) return undefined;
  if (operator === 'equals' || operator === 'contains') {
    const parsed = parseObservedShape(operand, true, true);
    if (!parsed.ok) return undefined;
    return { kind: 'literal', value: parsed.shape };
  }
  // Range endpoints and length bounds use canonical safe integers, not rounded JS values.
  const match = /^\[(-?(?:0|[1-9]\d*)),(-?(?:0|[1-9]\d*))\]$/u.exec(operand);
  if (!match || match[0] !== operand) return undefined;
  const min = Number(match[1]), max = Number(match[2]);
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max ||
      (operator === 'length' && min < 0)) return undefined;
  return { kind: 'bounds', min, max };
}

export function validPointerOperand(operator: PointerOperator, operand: unknown): boolean {
  return needsPointerOperand(operator) ? parseOperand(operator, operand) !== undefined : operand === undefined;
}

/** JSON structural equality: object order is irrelevant; array order is significant.
 * The parser bounds depth and total nodes. Membership visits disjoint subtrees.
 */
function equalShape(found: JsonShape, expected: JsonShape): boolean {
  switch (expected.kind) {
    case 'null':
      return found.kind === 'null';
    case 'string':
      return found.kind === 'string' && found.value === expected.value;
    case 'boolean':
      return found.kind === 'boolean' && found.value === expected.value;
    case 'number':
      return found.kind === 'number' && !!found.decimal && !!expected.decimal && decimalEqual(found.decimal, expected.decimal);
    case 'array':
      return found.kind === 'array' && found.items.length === expected.items.length &&
        expected.items.every((item, index) => equalShape(found.items[index]!, item));
    case 'object':
      if (found.kind !== 'object' || found.properties.size !== expected.properties.size) return false;
      for (const [key, item] of expected.properties) {
        const observed = found.properties.get(key);
        if (!observed || !equalShape(observed, item)) return false;
      }
      return true;
  }
}

function matchesOperand(operator: OperandOperator, operand: Operand, found: JsonShape): boolean {
  if (operand.kind === 'literal') {
    return operator === 'contains'
      ? found.kind === 'array' && found.items.some((item) => equalShape(item, operand.value))
      : equalShape(found, operand.value);
  }
  if (operator === 'length') return found.kind === 'string' && found.length >= operand.min && found.length <= operand.max;
  return found.kind === 'number' && !!found.decimal && matchesNumeric({
    minimum: { value: operand.min, exclusive: false }, maximum: { value: operand.max, exclusive: false },
  }, found.decimal);
}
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
  if (!Object.hasOwn(candidate, 'pointer') || !Object.hasOwn(candidate, 'operator') ||
      pointerTokens(candidate.pointer) === undefined || typeof candidate.operator !== 'string' ||
      !(pointerOperators as readonly string[]).includes(candidate.operator)) return false;
  const operator = candidate.operator as PointerOperator;
  const needsOperand = needsPointerOperand(operator);
  return Object.keys(candidate).length === (needsOperand ? 3 : 2) &&
    Object.hasOwn(candidate, 'operand') === needsOperand && validPointerOperand(operator, candidate.operand);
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
  const op = expectation.operator;
  const parsed = parseObservedShape(json, op === 'equals' || op === 'range' || op === 'contains', op === 'equals' || op === 'contains');
  if (!parsed.ok) return result(parsed.reason === 'invalidJson' ? 'FAIL' : 'INCONCLUSIVE', parsed.reason);
  const found = locate(parsed.shape, pointerTokens(expectation.pointer)!);
  if (found === false) return result('UNSUPPORTED', 'unsupported');
  if (needsPointerOperand(op)) {
    const operand = parseOperand(op, expectation.operand);
    if (!operand) return result('UNSUPPORTED', 'unsupported');
    const matched = found !== undefined && matchesOperand(op, operand, found);
    return matched ? result('PASS', 'matched') : result('FAIL', 'mismatch');
  }
  const matched = op === 'absent' ? found === undefined : op === 'exists' ? found !== undefined :
    found !== undefined && (op === found.kind || (op === 'integer' && found.kind === 'number' && found.integer));
  return matched ? result('PASS', 'matched') : result('FAIL', 'mismatch');
}
