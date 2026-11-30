import type { Verdict } from './contracts.ts';
import { parseObservedShape } from './json-shape.ts';
import type { JsonShape } from './json-shape.ts';
import { parseNumericLexeme } from './numeric-schema.ts';

export const pointerOperators = ['exists', 'absent', 'null', 'string', 'number', 'integer', 'boolean', 'object', 'array', 'equals', 'range', 'length', 'contains', 'uniqueBy', 'count'] as const;
export type PointerOperator = (typeof pointerOperators)[number];
// Literal operands preserve JSON text; uniqueBy uses a relative RFC 6901 pointer.
export type PointerExpectation = Readonly<{ pointer: string; operator: PointerOperator; operand?: string }>;
type Operand = Readonly<{ kind: 'literal'; value: JsonShape }> |
  Readonly<{ kind: 'bounds'; min: number; max: number }> |
  Readonly<{ kind: 'key'; tokens: readonly string[] }> |
  Readonly<{ kind: 'decimalBounds'; min: Decimal; max: Decimal }>;
type Decimal = NonNullable<ReturnType<typeof parseNumericLexeme>>;
type OperandOperator = 'equals' | 'range' | 'length' | 'contains' | 'uniqueBy' | 'count';

export function needsPointerOperand(operator: PointerOperator): operator is OperandOperator {
  return operator === 'equals' || operator === 'range' || operator === 'length' || operator === 'contains' || operator === 'uniqueBy' || operator === 'count';
}

function compareDecimal(a: Decimal, b: Decimal): bigint {
  const exponent = Math.min(a.exponent, b.exponent);
  return a.coefficient * 10n ** BigInt(a.exponent - exponent) - b.coefficient * 10n ** BigInt(b.exponent - exponent);
}

function decimalEqual(a: Decimal, b: Decimal): boolean {
  return compareDecimal(a, b) === 0n;
}

function parseOperand(operator: OperandOperator, operand: unknown): Operand | undefined {
  if (typeof operand !== 'string' || operand.length > 1024) return undefined;
  if (operator === 'uniqueBy') {
    const tokens = pointerTokens(operand);
    return tokens === undefined ? undefined : { kind: 'key', tokens };
  }
  if (operator === 'equals' || operator === 'contains') {
    const parsed = parseObservedShape(operand, true, true);
    if (!parsed.ok) return undefined;
    return { kind: 'literal', value: parsed.shape };
  }
  if (operator === 'range') {
    const parsed = parseObservedShape(operand, true);
    if (!parsed.ok || parsed.shape.kind !== 'array' || parsed.shape.items.length !== 2) return undefined;
    const [min, max] = parsed.shape.items;
    if (min.kind !== 'number' || max.kind !== 'number' || !min.decimal || !max.decimal || compareDecimal(min.decimal, max.decimal) > 0n) return undefined;
    return { kind: 'decimalBounds', min: min.decimal, max: max.decimal };
  }
  // Length and cardinality bounds remain canonical nonnegative safe integers.
  const match = /^\[(-?(?:0|[1-9]\d*)),(-?(?:0|[1-9]\d*))\]$/u.exec(operand);
  if (!match || match[0] !== operand) return undefined;
  const min = Number(match[1]), max = Number(match[2]);
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max ||
      min < 0) return undefined;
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

/** A type-tagged scalar identity. Canonical decimal normalization avoids rounding
 * and quadratic pairwise comparisons. Objects and arrays are not supported keys.
 */
function scalarKey(shape: JsonShape): string | undefined {
  switch (shape.kind) {
    case 'null': return 'null';
    case 'boolean': return shape.value === undefined ? undefined : 'boolean:' + shape.value;
    case 'string': return shape.value === undefined ? undefined : 'string:' + shape.value;
    case 'number': {
      if (!shape.decimal) return undefined;
      const { coefficient, exponent } = shape.decimal;
      if (coefficient === 0n) return 'number:0';
      const digits = coefficient.toString();
      const normalized = digits.replace(/0+$/u, '');
      return 'number:' + normalized + 'e' + (exponent + digits.length - normalized.length);
    }
    default: return undefined;
  }
}

function uniqueBy(found: JsonShape, tokens: readonly string[]): boolean {
  if (found.kind !== 'array') return false;
  const seen = new Set<string>();
  for (const item of found.items) {
    const value = locate(item, tokens);
    if (!value) return false;
    const key = scalarKey(value);
    if (key === undefined || seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

function matchesOperand(operator: OperandOperator, operand: Operand, found: JsonShape): boolean {
  if (operand.kind === 'key') return uniqueBy(found, operand.tokens);
  if (operand.kind === 'literal') {
    return operator === 'contains'
      ? found.kind === 'array' && found.items.some((item) => equalShape(item, operand.value))
      : equalShape(found, operand.value);
  }
  if (operand.kind === 'decimalBounds') return found.kind === 'number' && !!found.decimal &&
    compareDecimal(found.decimal, operand.min) >= 0n && compareDecimal(found.decimal, operand.max) <= 0n;
  const size = operator === 'length' && found.kind === 'string' ? found.length :
    operator === 'count' && found.kind === 'array' ? found.items.length :
    operator === 'count' && found.kind === 'object' ? found.properties.size : undefined;
  return size !== undefined && size >= operand.min && size <= operand.max;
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
  const literals = op === 'equals' || op === 'contains' || op === 'uniqueBy';
  const parsed = parseObservedShape(json, literals || op === 'range', literals);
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
